import { Injectable } from '@nestjs/common';
import {
  GameApplicationStatus,
  GameEventActorRole,
  GameEventType,
  type Game,
  type Prisma,
} from '@prisma/client';
import type { UserPublic } from '../auth/types/auth-response.type';
import { NotificationsService } from '../notifications/notifications.service';

interface GameEventInput {
  type: GameEventType;
  game: Pick<Game, 'id' | 'title' | 'masterId'>;
  actor: Pick<UserPublic, 'id'>;
  application?: { id: string; userId: string };
  note?: string | null;
  data?: Prisma.InputJsonObject;
  /** Майстер отримає про це окреме сповіщення. */
  skipMaster?: boolean;
}

const FOR_MASTER: GameEventType[] = [
  GameEventType.GAME_APPROVED,
  GameEventType.GAME_RETURNED,
  GameEventType.GAME_REMOVED,
  GameEventType.APPLICATION_SUBMITTED,
  GameEventType.APPLICATION_WITHDRAWN,
];

const FOR_PLAYER: GameEventType[] = [
  GameEventType.APPLICATION_APPROVED,
  GameEventType.APPLICATION_REJECTED,
  GameEventType.PLAYER_REMOVED,
];

const FOR_EVERYONE: GameEventType[] = [
  GameEventType.GAME_RESCHEDULED,
  GameEventType.GAME_CANCELLED,
];

/** Пише подію в журнал і сповіщення її отримувачам. Лише всередині транзакції самої дії. */
@Injectable()
export class GameEventsService {
  constructor(private readonly notifications: NotificationsService) {}

  async record(tx: Prisma.TransactionClient, input: GameEventInput): Promise<void> {
    const { type, game, actor, application } = input;
    const event = await tx.gameEvent.create({
      data: {
        type,
        gameId: game.id,
        applicationId: application?.id,
        actorId: actor.id,
        actorRole: this.actorRole(input),
        note: input.note,
        data: input.data,
      },
    });

    const recipients = new Set(await this.recipients(tx, input));
    recipients.delete(actor.id);
    if (input.skipMaster) recipients.delete(game.masterId);
    await this.notifications.notify(tx, { event, gameTitle: game.title, recipientIds: [...recipients] });
  }

  private actorRole({ game, actor, application }: GameEventInput): GameEventActorRole {
    if (actor.id === application?.userId) return GameEventActorRole.PLAYER;
    if (actor.id === game.masterId) return GameEventActorRole.MASTER;
    return GameEventActorRole.ADMIN;
  }

  private async recipients(
    tx: Prisma.TransactionClient,
    { type, game, application }: GameEventInput,
  ): Promise<string[]> {
    if (FOR_MASTER.includes(type)) return [game.masterId];
    if (FOR_PLAYER.includes(type)) return application ? [application.userId] : [];
    if (!FOR_EVERYONE.includes(type)) return [];

    const applications = await tx.gameApplication.findMany({
      where: {
        gameId: game.id,
        status: { in: [GameApplicationStatus.PENDING, GameApplicationStatus.APPROVED] },
      },
      select: { userId: true },
    });
    // Майстер теж у списку: якщо гру змінив адміністратор, він має про це дізнатися.
    return [game.masterId, ...applications.map((a) => a.userId)];
  }
}

import { Injectable } from '@nestjs/common';
import { GameEventType, type GameEvent, type Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { GameEmailsService } from './game-emails.service';
import { notificationPath } from './notification-path';

export interface NotifyInput {
  event: GameEvent;
  gameTitle: string;
  recipientIds: string[];
}

/** У цих подіях note — причина майстра чи модератора, а не текст гравця. */
const WITH_REASON: GameEventType[] = [
  GameEventType.APPLICATION_REJECTED,
  GameEventType.PLAYER_REMOVED,
  GameEventType.GAME_CANCELLED,
  GameEventType.GAME_RETURNED,
  GameEventType.GAME_REMOVED,
];

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: GameEmailsService,
  ) {}

  async notify(tx: Prisma.TransactionClient, input: NotifyInput): Promise<void> {
    const { event, gameTitle, recipientIds } = input;
    if (!recipientIds.length) return;
    const deliveries = await this.emails.enqueue(tx, event, recipientIds);
    await tx.notification.createMany({
      data: recipientIds.map((recipientId) => ({
        recipientId,
        eventId: event.id,
        gameTitle,
        emailDeliveryId: deliveries.get(recipientId),
      })),
    });
  }

  async list(userId: string, page: number, take: number) {
    const where = { recipientId: userId };
    const [rows, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        select: {
          id: true,
          gameTitle: true,
          readAt: true,
          createdAt: true,
          event: {
            select: {
              type: true,
              data: true,
              note: true,
              game: { select: { id: true, slug: true, status: true, reviewStatus: true, removedAt: true, masterId: true } },
              application: { select: { user: { select: { displayName: true } } } },
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * take,
        take,
      }),
      this.prisma.notification.count({ where }),
    ]);

    return {
      items: rows.map(({ event, ...row }) => {
        const data = (event.data ?? {}) as Record<string, string | null | undefined>;
        return {
          ...row,
          type: event.type,
          playerName: event.application?.user.displayName ?? null,
          previousStartsAt: data.previousStartsAt ?? null,
          startsAt: data.startsAt ?? null,
          reason: WITH_REASON.includes(event.type) ? event.note : null,
          url: notificationPath(event.type, event.game, event.game.masterId === userId),
        };
      }),
      total,
      page,
      totalPages: Math.ceil(total / take),
    };
  }

  async unreadCount(userId: string) {
    return {
      count: await this.prisma.notification.count({ where: { recipientId: userId, readAt: null } }),
    };
  }

  async markRead(userId: string, ids?: string[]) {
    await this.prisma.notification.updateMany({
      where: { recipientId: userId, readAt: null, ...(ids && { id: { in: ids } }) },
      data: { readAt: new Date() },
    });
    return this.unreadCount(userId);
  }
}

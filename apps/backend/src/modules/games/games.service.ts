import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  GameApplicationStatus,
  GameEventType,
  GameStatus,
  Prisma,
  UserRole,
  UserStatus,
  type Game,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { UploadsService } from '../uploads/uploads.service';
import { generateSlug } from '../content/utils/slug.util';
import type { UserPublic } from '../auth/types/auth-response.type';
import { GameEventsService } from './game-events.service';
import type { ApplyGameDto } from './dto/apply-game.dto';
import type { CreateGameDto } from './dto/create-game.dto';
import type { GameQueryDto } from './dto/game-query.dto';
import type { UpdateGameDto } from './dto/update-game.dto';
import type { MultipartFile } from '@fastify/multipart';
import {
  COVER_FOCUS_DEFAULTS,
  COVER_FOCUS_SELECT,
  coverFocusCreateData,
  coverFocusUpdateData,
  isClearedImageUrl,
} from '../../common/dto/cover-focus.dto';

const GAME_SELECT = {
  id: true,
  slug: true,
  title: true,
  description: true,
  coverImageUrl: true,
  ...COVER_FOCUS_SELECT,
  status: true,
  maxPlayers: true,
  startsAt: true,
  createdAt: true,
  updatedAt: true,
  master: {
    select: { id: true, displayName: true, avatarUrl: true },
  },
  gameSystem: {
    select: { id: true, slug: true, title: true },
  },
  _count: {
    select: {
      applications: {
        where: { status: GameApplicationStatus.APPROVED },
      },
    },
  },
} as const;

const APPROVED_PLAYERS_SELECT = {
  where: { status: GameApplicationStatus.APPROVED },
  select: { user: { select: { displayName: true } } },
  orderBy: { updatedAt: 'asc' as const },
};

const APPLICATION_SELECT = {
  id: true,
  status: true,
  message: true,
  createdAt: true,
  updatedAt: true,
  user: {
    select: { id: true, displayName: true, avatarUrl: true },
  },
} as const;

/** Хід заявки, який бачать і гравець, і майстер. */
const APPLICATION_EVENTS_SELECT = {
  select: { id: true, type: true, actorRole: true, note: true, createdAt: true },
  orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
};

const PERSON_SELECT = { id: true, displayName: true, avatarUrl: true, status: true } as const;

/** Назовні віддаємо лише ознаку видаленого акаунта (на нього не ставимо посилання), а не статус. */
function toPerson({ status, ...person }: Prisma.UserGetPayload<{ select: typeof PERSON_SELECT }>) {
  return { ...person, isDeleted: status === UserStatus.DELETED };
}

const PUBLIC_STATUSES: GameStatus[] = [
  GameStatus.OPEN,
  GameStatus.FULL,
  GameStatus.IN_PROGRESS,
  GameStatus.FINISHED,
];

const RECRUITMENT_STATUSES: GameStatus[] = [GameStatus.OPEN, GameStatus.FULL];

const USE_CANCEL_ACTION = 'Скасувати гру можна лише окремою дією «Скасувати гру».';

interface ApplicationChange {
  to: GameApplicationStatus;
  event: GameEventType;
  note?: string;
  /** Чому це сталося, якщо не через звичайне рішення (наприклад, ACCOUNT_DELETED). */
  cause?: string;
}

const CLOSED_STATUSES: GameStatus[] = [GameStatus.FINISHED, GameStatus.CANCELLED];

const ACTIVE_APPLICATION_STATUSES: GameApplicationStatus[] = [
  GameApplicationStatus.PENDING,
  GameApplicationStatus.APPROVED,
];

/** Гра вже позаду: завершена, скасована або набір лишився відкритим після дати початку. */
function isOver(game: Pick<Game, 'status' | 'startsAt'>, now: Date): boolean {
  if (CLOSED_STATUSES.includes(game.status)) return true;
  return RECRUITMENT_STATUSES.includes(game.status) && !!game.startsAt && game.startsAt < now;
}

/** Схвалений гравець зіграної гри лишається в її складі, решта активних заявок відкликається. */
function leavesWithAccount(
  application: { status: GameApplicationStatus },
  game: Pick<Game, 'status' | 'startsAt'>,
  now: Date,
): boolean {
  if (application.status === GameApplicationStatus.PENDING) return true;
  return application.status === GameApplicationStatus.APPROVED && !isOver(game, now);
}

/** Форма надсилає дату з точністю до хвилини, тож секунди перенесенням не вважаємо. */
function sameMinute(a: Date | null, b: Date | null): boolean {
  if (!a || !b) return a === b;
  return Math.floor(a.getTime() / 60_000) === Math.floor(b.getTime() / 60_000);
}

/** Публічний список ігор — лише дозволені статуси; ігнорує DRAFT/CANCELLED з query. */
function resolvePublicListStatus(status?: GameStatus): GameStatus | { in: GameStatus[] } {
  if (status && PUBLIC_STATUSES.includes(status)) {
    return status;
  }
  return { in: PUBLIC_STATUSES };
}

@Injectable()
export class GamesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploads: UploadsService,
    private readonly events: GameEventsService,
  ) {}

  async list(query: GameQueryDto) {
    const { page = 1, limit = 12, status, gameSystemId, search } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.GameWhereInput = {
      status: resolvePublicListStatus(status),
      ...(gameSystemId && { gameSystemId }),
      ...(search && {
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const [items, total] = await Promise.all([
      this.prisma.game.findMany({
        where,
        select: {
          id: true,
          slug: true,
          title: true,
          description: true,
          coverImageUrl: true,
          ...COVER_FOCUS_SELECT,
          status: true,
          maxPlayers: true,
          startsAt: true,
          createdAt: true,
          updatedAt: true,
          master: {
            select: { id: true, displayName: true, avatarUrl: true },
          },
          gameSystem: {
            select: { id: true, slug: true, title: true },
          },
          applications: APPROVED_PLAYERS_SELECT,
        },
        orderBy: [{ startsAt: 'asc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.game.count({ where }),
    ]);

    const mapped = items.map(({ applications, ...g }) => ({
      ...g,
      approvedCount: applications.length,
      approvedPlayers: applications.map((a) => a.user.displayName),
    }));

    return {
      items: mapped,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPrevPage: page > 1,
    };
  }

  async findBySlug(slug: string) {
    const game = await this.prisma.game.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        coverImageUrl: true,
        ...COVER_FOCUS_SELECT,
        status: true,
        maxPlayers: true,
        startsAt: true,
        createdAt: true,
        updatedAt: true,
        master: { select: PERSON_SELECT },
        gameSystem: {
          select: { id: true, slug: true, title: true },
        },
        applications: {
          where: { status: GameApplicationStatus.APPROVED },
          select: {
            id: true,
            status: true,
            user: { select: PERSON_SELECT },
          },
          orderBy: { updatedAt: 'asc' },
        },
      },
    });
    if (!game || !PUBLIC_STATUSES.includes(game.status)) {
      throw new NotFoundException('Гру не знайдено');
    }
    const { applications, master, ...rest } = game;
    return {
      ...rest,
      master: toPerson(master),
      approvedCount: applications.length,
      applications: applications.map((a) => ({ ...a, user: toPerson(a.user) })),
    };
  }

  async create(dto: CreateGameDto, user: UserPublic) {
    if (user.role !== UserRole.GAME_MASTER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Лише майстри можуть створювати ігри');
    }

    if (dto.status === GameStatus.CANCELLED) throw new BadRequestException(USE_CANCEL_ACTION);

    const slug = dto.slug?.trim() || generateSlug(dto.title);
    const existing = await this.prisma.game.findUnique({ where: { slug } });
    if (existing) throw new ConflictException(`Slug "${slug}" already exists`);

    if (dto.gameSystemId) {
      const sys = await this.prisma.gameSystem.findUnique({
        where: { id: dto.gameSystemId },
      });
      if (!sys) throw new NotFoundException('Game system not found');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      await this.assertActive(tx, user.id);
      return tx.game.create({
        data: {
          title: dto.title,
          slug,
          description: dto.description,
          status: dto.status ?? GameStatus.DRAFT,
          maxPlayers: dto.maxPlayers,
          startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
          masterId: user.id,
          gameSystemId: dto.gameSystemId || null,
          coverImageUrl: dto.coverImageUrl || null,
          ...coverFocusCreateData(dto),
        },
        select: GAME_SELECT,
      });
    });
    const { _count, ...rest } = created;
    return { ...rest, approvedCount: _count.applications, approvedPlayers: [] };
  }

  async update(id: string, dto: UpdateGameDto, user: UserPublic) {
    const game = await this.findOwnedOrAdmin(id, user);

    if (dto.slug && dto.slug !== game.slug) {
      const clash = await this.prisma.game.findUnique({ where: { slug: dto.slug } });
      if (clash) throw new ConflictException(`Slug "${dto.slug}" already exists`);
    }

    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockGame(tx, id);
      if (before.status === GameStatus.CANCELLED) {
        throw new ConflictException('Гру скасовано, змінити її вже не можна.');
      }
      if (dto.status === GameStatus.CANCELLED) throw new BadRequestException(USE_CANCEL_ACTION);
      if (
        dto.status === GameStatus.DRAFT &&
        before.status !== GameStatus.DRAFT &&
        (await tx.gameApplication.count({ where: { gameId: id } })) > 0
      ) {
        throw new ConflictException('Гру із заявками не можна повернути в чернетки. Її можна скасувати.');
      }

      const updated = await tx.game.update({
        where: { id },
        data: {
          ...(dto.title !== undefined && { title: dto.title }),
          ...(dto.slug !== undefined && { slug: dto.slug }),
          ...(dto.description !== undefined && { description: dto.description }),
          ...(dto.status !== undefined && { status: dto.status }),
          ...(dto.maxPlayers !== undefined && { maxPlayers: dto.maxPlayers }),
          ...(dto.startsAt !== undefined && {
            startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
          }),
          ...(dto.gameSystemId !== undefined && { gameSystemId: dto.gameSystemId || null }),
          ...(dto.coverImageUrl !== undefined && { coverImageUrl: dto.coverImageUrl || null }),
          ...coverFocusUpdateData(dto, {
            imageCleared: isClearedImageUrl(dto.coverImageUrl),
            imageReplaced:
              dto.coverImageUrl !== undefined &&
              !isClearedImageUrl(dto.coverImageUrl) &&
              dto.coverImageUrl !== game.coverImageUrl,
          }),
        },
        select: {
          id: true,
          slug: true,
          title: true,
          description: true,
          coverImageUrl: true,
          ...COVER_FOCUS_SELECT,
          status: true,
          maxPlayers: true,
          startsAt: true,
          createdAt: true,
          updatedAt: true,
          master: { select: { id: true, displayName: true, avatarUrl: true } },
          gameSystem: { select: { id: true, slug: true, title: true } },
        },
      });

      if (
        RECRUITMENT_STATUSES.includes(before.status) &&
        RECRUITMENT_STATUSES.includes(updated.status) &&
        !sameMinute(before.startsAt, updated.startsAt)
      ) {
        await this.events.record(tx, {
          type: GameEventType.GAME_RESCHEDULED,
          game: { ...before, title: updated.title },
          actor: user,
          data: {
            previousStartsAt: before.startsAt?.toISOString() ?? null,
            startsAt: updated.startsAt?.toISOString() ?? null,
          },
        });
      }

      return updated;
    });
  }

  async remove(id: string, user: UserPublic) {
    await this.findOwnedOrAdmin(id, user);
    await this.prisma.$transaction(async (tx) => {
      await this.lockGame(tx, id);
      if (await tx.gameApplication.count({ where: { gameId: id } })) {
        throw new ConflictException('На гру є заявки, тому видалити її не можна. Її можна скасувати.');
      }
      await tx.game.delete({ where: { id } });
    });
  }

  async cancel(id: string, user: UserPublic, reason?: string) {
    await this.findOwnedOrAdmin(id, user);
    await this.prisma.$transaction(async (tx) => {
      const game = await this.lockGame(tx, id);
      if (game.status === GameStatus.CANCELLED) throw new ConflictException('Гру вже скасовано.');
      if (game.status === GameStatus.FINISHED) {
        throw new ConflictException('Завершену гру скасувати не можна.');
      }
      await this.cancelLocked(tx, game, user, { note: reason?.trim() || undefined });
    });
    return { id, status: GameStatus.CANCELLED };
  }

  /** Скасування вже заблокованої гри. Подія йде першою: отримувачі сповіщень беруться з поточних статусів. */
  private async cancelLocked(
    tx: Prisma.TransactionClient,
    game: Game,
    actor: Pick<UserPublic, 'id'>,
    { note, cause }: { note?: string; cause?: string },
  ) {
    await this.events.record(tx, {
      type: GameEventType.GAME_CANCELLED,
      game,
      actor,
      note,
      data: { previousStatus: game.status, ...(cause && { cause }) },
    });
    await this.closeLocked(tx, game, actor, GameStatus.CANCELLED, cause);
  }

  /** Завершує життя гри: заявки без рішення закриваються, схвалені лишаються в складі. */
  private async closeLocked(
    tx: Prisma.TransactionClient,
    game: Game,
    actor: Pick<UserPublic, 'id'>,
    status: GameStatus,
    cause?: string,
  ) {
    const pending = await tx.gameApplication.findMany({
      where: { gameId: game.id, status: GameApplicationStatus.PENDING },
      select: { id: true, userId: true, status: true },
    });
    for (const application of pending) {
      await this.applyChange(tx, game, application, actor, {
        to: GameApplicationStatus.CLOSED,
        event: GameEventType.APPLICATION_CLOSED,
        cause,
      });
    }
    await tx.game.update({ where: { id: game.id }, data: { status } });
  }

  async apply(gameId: string, user: UserPublic, dto: ApplyGameDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.assertActive(tx, user.id);
      const game = await this.findAndLockGame(tx, gameId);
      if (!game || game.status !== GameStatus.OPEN) {
        if (game?.status === GameStatus.FULL) {
          throw new ConflictException('Набір на цю гру вже закрито.');
        }
        throw new NotFoundException('Гра не відкрита для заявок');
      }
      if (game.masterId === user.id) {
        throw new ConflictException('Не можна подати заявку на власну гру');
      }

      const existing = await tx.gameApplication.findUnique({
        where: { gameId_userId: { gameId, userId: user.id } },
      });
      if (existing?.status === GameApplicationStatus.PENDING) {
        throw new ConflictException('Ви вже подали заявку на цю гру');
      }
      if (existing?.status === GameApplicationStatus.APPROVED) {
        throw new ConflictException('Вас уже схвалено для цієї гри');
      }

      const select = { id: true, status: true, message: true, createdAt: true } as const;
      const application = existing
        ? await tx.gameApplication.update({
            where: { id: existing.id },
            data: {
              status: GameApplicationStatus.PENDING,
              message: dto.message ?? existing.message,
            },
            select,
          })
        : await tx.gameApplication.create({
            data: { gameId, userId: user.id, message: dto.message },
            select,
          });

      await this.events.record(tx, {
        type: GameEventType.APPLICATION_SUBMITTED,
        game,
        actor: user,
        application: { id: application.id, userId: user.id },
        note: application.message,
        data: { previousStatus: existing?.status ?? null },
      });
      return application;
    });
  }

  async updateApplication(
    gameId: string,
    appId: string,
    action: 'approve' | 'reject' | 'cancel',
    user: UserPublic,
    reason?: string,
  ) {
    const app = await this.prisma.gameApplication.findFirst({
      where: { id: appId, gameId },
      include: { game: true },
    });
    if (!app) throw new NotFoundException('Заявку не знайдено');

    if (action === 'cancel') {
      if (app.userId !== user.id && user.role !== UserRole.ADMIN) {
        throw new ForbiddenException('Ви не можете змінити цю заявку');
      }
      return this.changeApplication(gameId, appId, user, {
        from: GameApplicationStatus.PENDING,
        to: GameApplicationStatus.CANCELLED,
        event: GameEventType.APPLICATION_WITHDRAWN,
        conflict: 'Скасувати можна лише заявку «Очікує рішення»',
      }).then(({ application }) => application);
    }

    if (app.game.masterId !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Ви не можете керувати цією грою');
    }

    if (action === 'reject') {
      return this.changeApplication(gameId, appId, user, {
        from: GameApplicationStatus.PENDING,
        to: GameApplicationStatus.REJECTED,
        event: GameEventType.APPLICATION_REJECTED,
        note: reason?.trim() || undefined,
        conflict: 'Заявку можна відхилити лише у статусі «Очікує рішення».',
      }).then(({ application }) => application);
    }

    const { application, game } = await this.changeApplication(gameId, appId, user, {
      from: GameApplicationStatus.PENDING,
      to: GameApplicationStatus.APPROVED,
      event: GameEventType.APPLICATION_APPROVED,
      conflict: 'Заявку можна схвалити лише у статусі «Очікує рішення».',
    });
    return { ...application, game };
  }

  async removeApplication(gameId: string, appId: string, user: UserPublic, reason?: string) {
    const app = await this.prisma.gameApplication.findFirst({
      where: { id: appId, gameId },
      include: { game: true },
    });
    if (!app) throw new NotFoundException('Заявку не знайдено');

    if (app.game.masterId !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Ви не можете керувати цією грою');
    }

    const { application, game } = await this.changeApplication(gameId, appId, user, {
      from: GameApplicationStatus.APPROVED,
      to: GameApplicationStatus.REMOVED,
      event: GameEventType.PLAYER_REMOVED,
      note: reason?.trim() || undefined,
      conflict: 'Можна виключити лише схваленого гравця.',
    });
    return { ...application, game };
  }

  /**
   * Єдиний шлях зміни статусу заявки. Гра блокується першою, тому всі дії з нею йдуть послідовно,
   * а статус і кількість місць читаються вже під блокуванням: дві одночасні дії дають одну подію.
   */
  private async changeApplication(
    gameId: string,
    appId: string,
    user: UserPublic,
    change: ApplicationChange & { from: GameApplicationStatus; conflict: string },
  ) {
    return this.prisma.$transaction(async (tx) => {
      const game = await this.lockGame(tx, gameId);
      const current = await tx.gameApplication.findFirst({ where: { id: appId, gameId } });
      if (!current) throw new NotFoundException('Заявку не знайдено');
      if (game.status === GameStatus.CANCELLED) throw new ConflictException('Гру скасовано.');
      if (current.status !== change.from) throw new ConflictException(change.conflict);

      if (
        change.to === GameApplicationStatus.APPROVED &&
        game.maxPlayers &&
        (await this.countApproved(tx, gameId)) >= game.maxPlayers
      ) {
        throw new ConflictException('У грі вже набрано максимальну кількість гравців.');
      }

      const { application, status } = await this.applyChange(tx, game, current, user, change);

      return {
        application,
        game: {
          status,
          approvedCount: await this.countApproved(tx, gameId),
          maxPlayers: game.maxPlayers,
        },
      };
    });
  }

  /** Новий статус, перерахунок набору і подія. Гра вже має бути заблокована, а перехід перевірений. */
  private async applyChange(
    tx: Prisma.TransactionClient,
    game: Game,
    current: { id: string; userId: string; status: GameApplicationStatus },
    actor: Pick<UserPublic, 'id'>,
    { to, event, note, cause }: ApplicationChange,
  ) {
    const application = await tx.gameApplication.update({
      where: { id: current.id },
      data: { status: to },
      select: APPLICATION_SELECT,
    });

    const changesPlayers =
      current.status === GameApplicationStatus.APPROVED || to === GameApplicationStatus.APPROVED;
    const status = changesPlayers ? await this.syncRecruitmentStatus(tx, game) : game.status;

    await this.events.record(tx, {
      type: event,
      game,
      actor,
      application: { id: current.id, userId: current.userId },
      note,
      data: { previousStatus: current.status, ...(cause && { cause }) },
    });
    return { application, status };
  }

  /** Ігри та заявки, які зачепить видалення акаунта. */
  async accountDeletionPreview(userId: string) {
    const now = new Date();
    const [games, applications] = await Promise.all([
      this.prisma.game.findMany({
        where: { masterId: userId, status: { notIn: CLOSED_STATUSES } },
        select: {
          id: true,
          title: true,
          status: true,
          startsAt: true,
          applications: { select: { status: true } },
        },
        orderBy: [{ startsAt: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.gameApplication.findMany({
        where: { userId, status: { in: ACTIVE_APPLICATION_STATUSES } },
        select: { status: true, game: { select: { status: true, startsAt: true } } },
      }),
    ]);

    return {
      cancelledGames: games
        .filter((game) => game.applications.length > 0 && !isOver(game, now))
        .map(({ applications: all, status: _status, ...game }) => ({
          ...game,
          approvedCount: all.filter((a) => a.status === GameApplicationStatus.APPROVED).length,
          pendingCount: all.filter((a) => a.status === GameApplicationStatus.PENDING).length,
        })),
      deletedGameCount: games.filter((game) => game.applications.length === 0).length,
      withdrawnApplicationCount: applications.filter((a) => leavesWithAccount(a, a.game, now)).length,
    };
  }

  /**
   * Звільняє ігри від акаунта, який видаляють: чужі заявки й зіграні ігри лишаються на місці.
   * Викликати до знеособлення, у тій самій транзакції.
   */
  async releaseAccount(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    const actor = { id: userId };
    const cause = 'ACCOUNT_DELETED';
    const now = new Date();

    const mastered = await tx.game.findMany({
      where: { masterId: userId, status: { notIn: CLOSED_STATUSES } },
      select: { id: true },
    });
    for (const { id } of mastered) {
      const game = await this.findAndLockGame(tx, id);
      if (!game || CLOSED_STATUSES.includes(game.status)) continue;
      if (!(await tx.gameApplication.count({ where: { gameId: id } }))) {
        await tx.game.delete({ where: { id } });
      } else if (isOver(game, now)) {
        // Гра вже відбулася, майстер лише не змінив статус: «скасовано» було б неправдою.
        await this.closeLocked(tx, game, actor, GameStatus.FINISHED, cause);
      } else {
        await this.cancelLocked(tx, game, actor, { note: 'Майстер видалив акаунт.', cause });
      }
    }

    const applications = await tx.gameApplication.findMany({
      where: { userId, status: { in: ACTIVE_APPLICATION_STATUSES } },
      select: { id: true, gameId: true },
    });
    for (const { id, gameId } of applications) {
      const game = await this.lockGame(tx, gameId);
      const current = await tx.gameApplication.findUniqueOrThrow({ where: { id } });
      if (!leavesWithAccount(current, game, now)) continue;
      await this.applyChange(tx, game, current, actor, {
        to: GameApplicationStatus.CANCELLED,
        event: GameEventType.APPLICATION_WITHDRAWN,
        cause,
      });
    }
  }

  async listMyGames(user: UserPublic) {
    const where: Prisma.GameWhereInput =
      user.role === UserRole.ADMIN ? {} : { masterId: user.id };

    const items = await this.prisma.game.findMany({
      where,
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        coverImageUrl: true,
        ...COVER_FOCUS_SELECT,
        status: true,
        maxPlayers: true,
        startsAt: true,
        createdAt: true,
        updatedAt: true,
        master: { select: { id: true, displayName: true, avatarUrl: true } },
        gameSystem: { select: { id: true, slug: true, title: true } },
      },
      orderBy: [{ updatedAt: 'desc' }],
    });

    const enriched = await Promise.all(
      items.map(async (g) => {
        const [pendingApplicationCount, approvedCount, applicationCount] = await Promise.all([
          this.prisma.gameApplication.count({
            where: { gameId: g.id, status: GameApplicationStatus.PENDING },
          }),
          this.prisma.gameApplication.count({
            where: { gameId: g.id, status: GameApplicationStatus.APPROVED },
          }),
          this.prisma.gameApplication.count({ where: { gameId: g.id } }),
        ]);
        return { ...g, pendingApplicationCount, approvedCount, applicationCount };
      }),
    );

    return enriched;
  }

  async findByIdForManage(id: string, user: UserPublic) {
    const game = await this.prisma.game.findUnique({
      where: { id },
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        coverImageUrl: true,
        ...COVER_FOCUS_SELECT,
        status: true,
        maxPlayers: true,
        startsAt: true,
        createdAt: true,
        updatedAt: true,
        master: { select: { id: true, displayName: true, avatarUrl: true } },
        gameSystem: { select: { id: true, slug: true, title: true } },
      },
    });
    if (!game) throw new NotFoundException('Гру не знайдено');
    if (game.master.id !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Доступ заборонено');
    }
    const [approvedCount, applicationCount] = await Promise.all([
      this.prisma.gameApplication.count({
        where: { gameId: id, status: GameApplicationStatus.APPROVED },
      }),
      this.prisma.gameApplication.count({ where: { gameId: id } }),
    ]);
    return { ...game, approvedCount, applicationCount };
  }

  async listMyApplications(user: UserPublic) {
    const applications = await this.prisma.gameApplication.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        status: true,
        message: true,
        createdAt: true,
        updatedAt: true,
        events: APPLICATION_EVENTS_SELECT,
        game: {
          select: {
            id: true,
            slug: true,
            title: true,
            status: true,
            startsAt: true,
            master: { select: { id: true, displayName: true } },
            events: {
              where: { type: GameEventType.GAME_CANCELLED },
              select: { note: true },
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return applications.map(({ game: { events, ...game }, ...application }) => ({
      ...application,
      game: { ...game, cancelReason: events[0]?.note ?? null },
    }));
  }

  async listGameApplications(gameId: string, user: UserPublic) {
    await this.findOwnedOrAdmin(gameId, user);

    const applications = await this.prisma.gameApplication.findMany({
      where: { gameId },
      select: { ...APPLICATION_SELECT, user: { select: PERSON_SELECT }, events: APPLICATION_EVENTS_SELECT },
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
    });
    return applications.map((a) => ({ ...a, user: toPerson(a.user) }));
  }

  async getMyApplicationForGame(gameId: string, user: UserPublic) {
    const app = await this.prisma.gameApplication.findUnique({
      where: { gameId_userId: { gameId, userId: user.id } },
      select: {
        id: true,
        status: true,
        message: true,
        createdAt: true,
      },
    });
    return { application: app };
  }

  async uploadCover(id: string, file: MultipartFile, user: UserPublic) {
    const game = await this.findOwnedOrAdmin(id, user);
    if (game.status === GameStatus.CANCELLED) {
      throw new ConflictException('Гру скасовано, змінити її вже не можна.');
    }
    const saved = await this.uploads.saveImage(file);
    const updated = await this.prisma.game.update({
      where: { id },
      data: { coverImageUrl: saved.url, ...COVER_FOCUS_DEFAULTS },
      select: GAME_SELECT,
    });
    const { _count, ...rest } = updated;
    return { ...rest, approvedCount: _count.applications, upload: saved };
  }

  /**
   * Не дає створити гру чи заявку від акаунта, який саме зараз видаляють: запит уже пройшов вхід,
   * але видалення тримає рядок користувача. Блокувати до гри, інакше можливе взаємне блокування.
   */
  private async assertActive(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    const [user] = await tx.$queryRaw<Array<{ status: UserStatus }>>`
      SELECT status FROM "User" WHERE id = ${userId} FOR SHARE`;
    if (user?.status !== UserStatus.ACTIVE) throw new UnauthorizedException('Обліковий запис неактивний');
  }

  private async findAndLockGame(tx: Prisma.TransactionClient, id: string) {
    await tx.$executeRaw`SELECT id FROM "Game" WHERE id = ${id} FOR UPDATE`;
    return tx.game.findUnique({ where: { id } });
  }

  private async lockGame(tx: Prisma.TransactionClient, id: string) {
    const game = await this.findAndLockGame(tx, id);
    if (!game) throw new NotFoundException('Гру не знайдено');
    return game;
  }

  private async countApproved(tx: Prisma.TransactionClient, gameId: string) {
    return tx.gameApplication.count({
      where: { gameId, status: GameApplicationStatus.APPROVED },
    });
  }

  private async syncRecruitmentStatus(
    tx: Prisma.TransactionClient,
    game: { id: string; status: GameStatus; maxPlayers: number | null },
  ): Promise<GameStatus> {
    if (!game.maxPlayers || game.maxPlayers <= 0) return game.status;
    if (!RECRUITMENT_STATUSES.includes(game.status)) return game.status;

    const approvedCount = await this.countApproved(tx, game.id);
    const targetStatus =
      approvedCount >= game.maxPlayers ? GameStatus.FULL : GameStatus.OPEN;

    if (targetStatus !== game.status) {
      await tx.game.update({ where: { id: game.id }, data: { status: targetStatus } });
      return targetStatus;
    }
    return game.status;
  }

  private async findOwnedOrAdmin(id: string, user: UserPublic) {
    const game = await this.prisma.game.findUnique({ where: { id } });
    if (!game) throw new NotFoundException('Гру не знайдено');
    if (game.masterId !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Ви не можете керувати цією грою');
    }
    return game;
  }
}

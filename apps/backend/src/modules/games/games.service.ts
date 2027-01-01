import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AdminActionType,
  GameApplicationStatus,
  GameEventType,
  GameReviewStatus,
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
import { COMMUNITY_TAG_SELECT, resolveCommunityTag, toCommunityTag } from '../communities/community-tag';
import { PUBLIC_COMMUNITY_WHERE } from '../communities/community-visibility';
import { AdminActionsService, type AdminActionInput } from '../admin-actions/admin-actions.service';
import { GameEventsService } from './game-events.service';
import { countConducted, GAMES_BEFORE_TRUST } from './game-review';
import { isPublicGame, PUBLIC_GAME_STATUSES, PUBLIC_GAME_WHERE } from './game-visibility';
import type { AdminGameQueryDto } from './dto/admin-game-query.dto';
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

/** Назовні віддаємо не статус, а лише те, що публічного профілю немає й посилання на нього не потрібне. */
function toPerson({ status, ...person }: Prisma.UserGetPayload<{ select: typeof PERSON_SELECT }>) {
  return { ...person, noProfile: status !== UserStatus.ACTIVE };
}

/** Стан перевірки: його бачать лише майстер і адміни. */
const REVIEW_SELECT = { reviewStatus: true, reviewReason: true, removedAt: true, removedReason: true } as const;

const MANAGED_LIST_SELECT = {
  id: true,
  slug: true,
  title: true,
  description: true,
  coverImageUrl: true,
  ...COVER_FOCUS_SELECT,
  status: true,
  ...REVIEW_SELECT,
  maxPlayers: true,
  startsAt: true,
  createdAt: true,
  updatedAt: true,
  master: { select: { id: true, displayName: true, avatarUrl: true } },
  gameSystem: { select: { id: true, slug: true, title: true } },
  applications: { select: { status: true } },
} satisfies Prisma.GameSelect;

function withApplicationCounts({ applications, ...game }: Prisma.GameGetPayload<{ select: typeof MANAGED_LIST_SELECT }>) {
  const count = (status: GameApplicationStatus) => applications.filter((a) => a.status === status).length;
  return {
    ...game,
    pendingApplicationCount: count(GameApplicationStatus.PENDING),
    approvedCount: count(GameApplicationStatus.APPROVED),
    applicationCount: applications.length,
  };
}

/** Скасовану гру та гру, яку прибрав модератор, змінити вже не може ніхто. */
function assertEditable(game: Pick<Game, 'status' | 'removedAt'>): void {
  if (game.removedAt) throw new ConflictException('Гру прибрав модератор, змінити її вже не можна.');
  if (game.status === GameStatus.CANCELLED) throw new ConflictException('Гру скасовано, змінити її вже не можна.');
}

const RECRUITMENT_STATUSES: GameStatus[] = [GameStatus.OPEN, GameStatus.FULL];

const USE_CANCEL_ACTION = 'Скасувати гру можна лише окремою дією «Скасувати гру».';

interface ApplicationChange {
  to: GameApplicationStatus;
  event: GameEventType;
  note?: string;
  /** Чому це сталося, якщо не через звичайне рішення (наприклад, ACCOUNT_DELETED). */
  cause?: string;
}

/** Знята з публікації гра наступного разу публікується наново, з перевіркою, якщо вона ще потрібна. */
const BACK_TO_DRAFT = { status: GameStatus.DRAFT, reviewStatus: null, changedAfterReview: false } as const;

function canPublish(user: UserPublic): boolean {
  return user.role === UserRole.GAME_MASTER || user.role === UserRole.ADMIN;
}

/** Поля форми, зміни яких адміном потрапляють у журнал. */
const LOGGED_FIELDS = [
  'title', 'slug', 'description', 'status', 'maxPlayers', 'startsAt', 'gameSystemId', 'communityId', 'coverImageUrl',
] as const;

/** Лише змінені поля: порівнюються так, як вони лягають у JSON. */
function changedFields(before: Game, after: Game) {
  const pick = (game: Game) => JSON.parse(JSON.stringify(game)) as Record<string, string | number | null>;
  const [a, b] = [pick(before), pick(after)];
  const changed = LOGGED_FIELDS.filter((field) => a[field] !== b[field]);
  return {
    before: Object.fromEntries(changed.map((field) => [field, a[field]])),
    after: Object.fromEntries(changed.map((field) => [field, b[field]])),
  };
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

/** Для сторінки спільноти: майбутні ігри (разом з іграми без дати й тими, що йдуть) окремо від минулих. */
function whenWhere(when: GameQueryDto['when']): Prisma.GameWhereInput {
  const now = new Date();
  if (when === 'past') {
    return {
      OR: [
        { status: GameStatus.FINISHED },
        { status: { in: RECRUITMENT_STATUSES }, startsAt: { lt: now } },
      ],
    };
  }
  return {
    OR: [
      { status: GameStatus.IN_PROGRESS },
      { status: { in: RECRUITMENT_STATUSES }, OR: [{ startsAt: null }, { startsAt: { gte: now } }] },
    ],
  };
}

/** Публічний список ігор — лише дозволені статуси; ігнорує DRAFT/CANCELLED з query. */
function publicListWhere(status?: GameStatus): Prisma.GameWhereInput {
  return status && PUBLIC_GAME_STATUSES.includes(status) ? { ...PUBLIC_GAME_WHERE, status } : PUBLIC_GAME_WHERE;
}

@Injectable()
export class GamesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploads: UploadsService,
    private readonly events: GameEventsService,
    private readonly actions: AdminActionsService,
  ) {}

  async list(query: GameQueryDto) {
    const { page = 1, limit = 12, status, gameSystemId, community, when, search } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.GameWhereInput = {
      ...publicListWhere(status),
      ...(gameSystemId && { gameSystemId }),
      ...(community && { community: { slug: community, ...PUBLIC_COMMUNITY_WHERE } }),
      ...(when && { AND: whenWhere(when) }),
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
          community: COMMUNITY_TAG_SELECT,
          applications: APPROVED_PLAYERS_SELECT,
        },
        orderBy: [{ startsAt: when === 'past' ? { sort: 'desc', nulls: 'last' } : 'asc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.game.count({ where }),
    ]);

    const mapped = items.map(({ applications, community: tag, ...g }) => ({
      ...g,
      community: toCommunityTag(tag),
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
        reviewStatus: true,
        removedAt: true,
        maxPlayers: true,
        startsAt: true,
        createdAt: true,
        updatedAt: true,
        master: { select: PERSON_SELECT },
        gameSystem: {
          select: { id: true, slug: true, title: true },
        },
        community: COMMUNITY_TAG_SELECT,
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
    if (!game || !isPublicGame(game)) {
      throw new NotFoundException('Гру не знайдено');
    }
    const { applications, master, community, reviewStatus: _reviewStatus, removedAt: _removedAt, ...rest } = game;
    return {
      ...rest,
      community: toCommunityTag(community),
      master: toPerson(master),
      approvedCount: applications.length,
      applications: applications.map((a) => ({ ...a, user: toPerson(a.user) })),
    };
  }

  async create(dto: CreateGameDto, user: UserPublic) {
    if (!canPublish(user)) {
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
      const status = dto.status ?? GameStatus.DRAFT;
      return tx.game.create({
        data: {
          title: dto.title,
          slug,
          description: dto.description,
          status,
          ...(status !== GameStatus.DRAFT && (await this.publicationReview(tx, user))),
          maxPlayers: dto.maxPlayers,
          startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
          masterId: user.id,
          gameSystemId: dto.gameSystemId || null,
          communityId: await resolveCommunityTag(tx, {
            next: dto.communityId,
            current: null,
            ownerId: user.id,
            userId: user.id,
          }),
          coverImageUrl: dto.coverImageUrl || null,
          ...coverFocusCreateData(dto),
        },
        select: { ...GAME_SELECT, ...REVIEW_SELECT },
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
      await this.assertActive(tx, user.id);
      const before = await this.lockGame(tx, id);
      assertEditable(before);
      if (dto.status === GameStatus.CANCELLED) throw new BadRequestException(USE_CANCEL_ACTION);
      if (before.status === GameStatus.DRAFT && dto.status && dto.status !== GameStatus.DRAFT && !canPublish(user)) {
        throw new ForbiddenException('Публікувати ігри можуть лише майстри');
      }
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
          ...(await this.reviewAfterEdit(tx, before, dto, user)),
          ...(dto.title !== undefined && { title: dto.title }),
          ...(dto.slug !== undefined && { slug: dto.slug }),
          ...(dto.description !== undefined && { description: dto.description }),
          ...(dto.status !== undefined && { status: dto.status }),
          ...(dto.maxPlayers !== undefined && { maxPlayers: dto.maxPlayers }),
          ...(dto.startsAt !== undefined && {
            startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
          }),
          communityId: await resolveCommunityTag(tx, {
            next: dto.communityId,
            current: before.communityId,
            ownerId: before.masterId,
            userId: user.id,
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
          ...REVIEW_SELECT,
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

      const changes = changedFields(before, await tx.game.findUniqueOrThrow({ where: { id } }));
      if (Object.keys(changes.after).length) {
        await this.logIfForeign(tx, user, { ...before, title: updated.title }, { type: AdminActionType.GAME_EDITED, ...changes });
      }
      return updated;
    });
  }

  async remove(id: string, user: UserPublic) {
    await this.findOwnedOrAdmin(id, user);
    await this.prisma.$transaction(async (tx) => {
      const game = await this.lockGame(tx, id);
      if (game.removedAt) throw new ConflictException('Гру прибрав модератор, стерти її не можна.');
      if (await tx.gameApplication.count({ where: { gameId: id } })) {
        throw new ConflictException('На гру є заявки, тому видалити її не можна. Її можна скасувати.');
      }
      await tx.game.delete({ where: { id } });
      await this.logIfForeign(tx, user, game, { type: AdminActionType.GAME_DELETED });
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
      await this.logIfForeign(tx, user, game, { type: AdminActionType.GAME_CANCELLED, reason });
    });
    return { id, status: GameStatus.CANCELLED };
  }

  /** Скасування вже заблокованої гри. Подія йде першою: отримувачі сповіщень беруться з поточних статусів. */
  private async cancelLocked(
    tx: Prisma.TransactionClient,
    game: Game,
    actor: Pick<UserPublic, 'id'>,
    { note, cause, skipMaster }: { note?: string; cause?: string; skipMaster?: boolean },
  ) {
    await this.events.record(tx, {
      skipMaster,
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

  /**
   * Прибирає гру з сайту назавжди. Причину бачить лише майстер, гравці майбутньої гри дізнаються про скасування.
   * Гра вже має бути заблокована.
   */
  async takeDownLocked(tx: Prisma.TransactionClient, game: Game, actor: UserPublic, reason: string): Promise<void> {
    if (game.removedAt) throw new ConflictException('Гру вже прибрано.');
    if (game.status === GameStatus.DRAFT) throw new ConflictException('Ця гра ще не опублікована.');
    const cause = 'GAME_REMOVED';
    if (!isOver(game, new Date())) {
      await this.cancelLocked(tx, game, actor, { note: 'Гру прибрано з сайту.', cause, skipMaster: true });
    } else if (!CLOSED_STATUSES.includes(game.status)) {
      await this.closeLocked(tx, game, actor, GameStatus.FINISHED, cause);
    }
    await tx.game.update({ where: { id: game.id }, data: { removedAt: new Date(), removedReason: reason } });
    await this.events.record(tx, { type: GameEventType.GAME_REMOVED, game, actor, note: reason });
  }

  async apply(gameId: string, user: UserPublic, dto: ApplyGameDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.assertActive(tx, user.id);
      const game = await this.findAndLockGame(tx, gameId);
      if (!game || !isPublicGame(game) || game.status !== GameStatus.OPEN) {
        if (game && isPublicGame(game) && game.status === GameStatus.FULL) {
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
        action: AdminActionType.APPLICATION_CANCELLED,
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
        action: AdminActionType.APPLICATION_REJECTED,
        note: reason?.trim() || undefined,
        conflict: 'Заявку можна відхилити лише у статусі «Очікує рішення».',
      }).then(({ application }) => application);
    }

    const { application, game } = await this.changeApplication(gameId, appId, user, {
      from: GameApplicationStatus.PENDING,
      to: GameApplicationStatus.APPROVED,
      event: GameEventType.APPLICATION_APPROVED,
      action: AdminActionType.APPLICATION_APPROVED,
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
      action: AdminActionType.PLAYER_REMOVED,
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
    change: ApplicationChange & { from: GameApplicationStatus; action: AdminActionType; conflict: string },
  ) {
    return this.prisma.$transaction(async (tx) => {
      const game = await this.lockGame(tx, gameId);
      const current = await tx.gameApplication.findFirst({ where: { id: appId, gameId } });
      if (!current) throw new NotFoundException('Заявку не знайдено');
      if (game.removedAt) throw new ConflictException('Гру прибрав модератор.');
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
      if (current.userId !== user.id) {
        await this.logIfForeign(tx, user, game, {
          type: change.action,
          reason: change.note,
          before: { userId: current.userId, status: current.status },
          after: { userId: current.userId, status: change.to },
        });
      }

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
    const { unfinished, ...preview } = await this.releasePreview(userId);
    return { ...preview, deletedGameCount: unfinished.filter((game) => game.applications.length === 0).length };
  }

  /** Те саме для блокування: ігри без заявок не зникають, а повертаються в чернетки. */
  async blockPreview(userId: string) {
    const { unfinished, ...preview } = await this.releasePreview(userId);
    const now = new Date();
    const drafted = unfinished.filter(
      (game) =>
        game.status !== GameStatus.DRAFT &&
        game.applications.length === 0 &&
        !(isPublicGame(game) && isOver(game, now)),
    );
    return { ...preview, draftedGameCount: drafted.length };
  }

  private async releasePreview(userId: string) {
    const now = new Date();
    const [unfinished, applications] = await Promise.all([
      this.prisma.game.findMany({
        where: { masterId: userId, status: { notIn: CLOSED_STATUSES } },
        select: {
          id: true,
          title: true,
          status: true,
          reviewStatus: true,
          removedAt: true,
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
      unfinished,
      cancelledGames: unfinished
        .filter((game) => game.applications.length > 0 && !isOver(game, now))
        .map(({ applications: all, status: _status, reviewStatus: _reviewStatus, removedAt: _removedAt, ...game }) => ({
          ...game,
          approvedCount: all.filter((a) => a.status === GameApplicationStatus.APPROVED).length,
          pendingCount: all.filter((a) => a.status === GameApplicationStatus.PENDING).length,
        })),
      withdrawnApplicationCount: applications.filter((a) => leavesWithAccount(a, a.game, now)).length,
    };
  }

  /**
   * Звільняє ігри від акаунта, який видаляють: чужі заявки й зіграні ігри лишаються на місці.
   * Викликати до знеособлення, у тій самій транзакції.
   */
  async releaseAccount(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await this.release(tx, userId, {
      actor: { id: userId },
      cause: 'ACCOUNT_DELETED',
      note: 'Майстер видалив акаунт.',
      releaseEmpty: async (game) => {
        await tx.game.delete({ where: { id: game.id } });
      },
    });
  }

  /** Те саме для блокування. Гравцям не кажемо про нього: лише те, що гри не буде. */
  async suspendAccount(tx: Prisma.TransactionClient, userId: string, actorId: string): Promise<void> {
    const now = new Date();
    await this.release(tx, userId, {
      actor: { id: actorId },
      cause: 'ACCOUNT_BLOCKED',
      note: 'Майстер не зможе провести гру.',
      releaseEmpty: async (game) => {
        if (game.status === GameStatus.DRAFT) return;
        const data = isPublicGame(game) && isOver(game, now) ? { status: GameStatus.FINISHED } : BACK_TO_DRAFT;
        await tx.game.update({ where: { id: game.id }, data });
      },
    });
  }

  private async release(
    tx: Prisma.TransactionClient,
    userId: string,
    { actor, cause, note, releaseEmpty }: {
      actor: Pick<UserPublic, 'id'>;
      cause: string;
      note: string;
      /** Що робити з грою, на яку ніхто не подавався. */
      releaseEmpty: (game: Game) => Promise<void>;
    },
  ): Promise<void> {
    const now = new Date();
    const mastered = await tx.game.findMany({
      where: { masterId: userId, status: { notIn: CLOSED_STATUSES } },
      select: { id: true },
    });
    for (const { id } of mastered) {
      const game = await this.findAndLockGame(tx, id);
      if (!game || CLOSED_STATUSES.includes(game.status)) continue;
      if (!(await tx.gameApplication.count({ where: { gameId: id } }))) {
        await releaseEmpty(game);
      } else if (isOver(game, now)) {
        // Гра вже відбулася, майстер лише не змінив статус: «скасовано» було б неправдою.
        await this.closeLocked(tx, game, actor, GameStatus.FINISHED, cause);
      } else {
        await this.cancelLocked(tx, game, actor, { note, cause });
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

  /** Чи потраплять нові ігри майстра на перевірку. */
  async publishing(user: UserPublic) {
    const conducted = await countConducted(this.prisma, user.id);
    return {
      needsReview: user.role !== UserRole.ADMIN && conducted < GAMES_BEFORE_TRUST,
      conducted,
      required: GAMES_BEFORE_TRUST,
    };
  }

  async listMyGames(user: UserPublic) {
    const games = await this.prisma.game.findMany({
      where: { masterId: user.id },
      select: MANAGED_LIST_SELECT,
      orderBy: { updatedAt: 'desc' },
    });
    return games.map(withApplicationCounts);
  }

  async adminList({ page = 1, limit = 20, search, status }: AdminGameQueryDto) {
    const term = search?.trim();
    const where: Prisma.GameWhereInput = {
      status,
      ...(term && {
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { master: { displayName: { contains: term, mode: 'insensitive' } } },
        ],
      }),
    };
    const [games, total] = await Promise.all([
      this.prisma.game.findMany({
        where,
        select: MANAGED_LIST_SELECT,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.game.count({ where }),
    ]);
    return {
      items: games.map(withApplicationCounts),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPrevPage: page > 1,
    };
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
        ...REVIEW_SELECT,
        maxPlayers: true,
        startsAt: true,
        createdAt: true,
        updatedAt: true,
        master: { select: { id: true, displayName: true, avatarUrl: true } },
        gameSystem: { select: { id: true, slug: true, title: true } },
        // Разом із прихованою: інакше форма, збережена без змін, стерла б тег.
        community: { select: { id: true, name: true } },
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
            reviewStatus: true,
            removedAt: true,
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
    return applications.map(({ game: { events, reviewStatus, removedAt, ...game }, ...application }) => ({
      ...application,
      game: {
        ...game,
        hasPage: isPublicGame({ ...game, reviewStatus, removedAt }),
        cancelReason: events[0]?.note ?? null,
      },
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
    assertEditable(game);
    const saved = await this.uploads.saveImage(file);
    const updated = await this.prisma.$transaction(async (tx) => {
      const before = await this.lockGame(tx, id);
      assertEditable(before);
      await this.logIfForeign(tx, user, before, {
        type: AdminActionType.GAME_EDITED,
        before: { coverImageUrl: before.coverImageUrl },
        after: { coverImageUrl: saved.url },
      });
      return tx.game.update({
        where: { id },
        data: {
          coverImageUrl: saved.url,
          ...COVER_FOCUS_DEFAULTS,
          ...(await this.reviewAfterEdit(tx, before, { coverImageUrl: saved.url }, user)),
        },
        select: GAME_SELECT,
      });
    });
    const { _count, ...rest } = updated;
    return { ...rest, approvedCount: _count.applications, upload: saved };
  }

  /**
   * Не дає створити чи опублікувати гру або подати заявку від акаунта, який саме зараз видаляють чи блокують:
   * запит уже пройшов вхід, але видалення тримає рядок користувача. Блокувати до гри, інакше можливе взаємне блокування.
   */
  private async assertActive(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    const [user] = await tx.$queryRaw<Array<{ status: UserStatus }>>`
      SELECT status FROM "User" WHERE id = ${userId} FOR SHARE`;
    if (user?.status !== UserStatus.ACTIVE) throw new UnauthorizedException('Обліковий запис неактивний');
  }

  /** Стан перевірки в момент публікації. Ігри, які публікує адмін, перевіряти нікому. */
  private async publicationReview(tx: Prisma.TransactionClient, user: UserPublic, masterId = user.id) {
    const trusted = user.role === UserRole.ADMIN || (await countConducted(tx, masterId)) >= GAMES_BEFORE_TRUST;
    return {
      reviewStatus: trusted ? GameReviewStatus.APPROVED : GameReviewStatus.PENDING,
      reviewReason: null,
      changedAfterReview: false,
    };
  }

  /** Як правка змінює стан перевірки: публікація, повернення в чернетки або новий текст схваленої гри. */
  private async reviewAfterEdit(
    tx: Prisma.TransactionClient,
    before: Game,
    dto: UpdateGameDto,
    user: UserPublic,
  ): Promise<Prisma.GameUncheckedUpdateInput> {
    const status = dto.status ?? before.status;
    if (status === GameStatus.DRAFT) return before.status === GameStatus.DRAFT ? {} : BACK_TO_DRAFT;
    if (before.status === GameStatus.DRAFT) return this.publicationReview(tx, user, before.masterId);

    const newText = (['title', 'description', 'coverImageUrl'] as const).some(
      (field) => dto[field] !== undefined && (dto[field] || null) !== before[field],
    );
    if (!newText || before.reviewStatus !== GameReviewStatus.APPROVED || user.role === UserRole.ADMIN) return {};
    return (await countConducted(tx, before.masterId)) < GAMES_BEFORE_TRUST ? { changedAfterReview: true } : {};
  }

  /** У журнал ідуть дії адміна з чужою грою. Майстер зі своєю грою діє без запису. */
  private async logIfForeign(
    tx: Prisma.TransactionClient,
    user: UserPublic,
    game: Pick<Game, 'id' | 'title' | 'masterId'>,
    action: Omit<AdminActionInput, 'actorId' | 'target'>,
  ): Promise<void> {
    if (game.masterId === user.id) return;
    await this.actions.record(tx, {
      ...action,
      actorId: user.id,
      target: { type: 'GAME', id: game.id, title: game.title },
    });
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

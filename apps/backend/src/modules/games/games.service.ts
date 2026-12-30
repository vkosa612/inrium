import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GameApplicationStatus,
  GameStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { computeOccupancy, type OccupancyFilter } from './game-occupancy';
import {
  allowedStatusTransitions,
  assertCanApply,
  assertCanApprove,
  assertCanLeave,
  assertCapacityNotBelowApproved,
  assertCreateStatus,
  assertRemovalCooldownElapsed,
  assertStatusTransition,
  DEFAULT_REMOVAL_COOLDOWN_DAYS,
  nextRecruitmentStatus,
  normalizeTimeZone,
} from './game-lifecycle';
import { NotificationsService } from '../notifications/notifications.service';
import { PUBLIC_GAME_STATUSES, PUBLIC_GAME_ORDER_SQL } from './game-sort';
import { normalizeGamePayment } from './game-payment';
import { PrismaService } from '../../prisma/prisma.service';
import { UploadsService } from '../uploads/uploads.service';
import { generateSlug } from '../content/utils/slug.util';
import type { UserPublic } from '../auth/types/auth-response.type';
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
  timeZone: true,
  isPaid: true,
  priceMinor: true,
  currency: true,
  priceUnit: true,
  beginnerFriendly: true,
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
  events: {
    select: { id: true, fromStatus: true, toStatus: true, createdAt: true, actorId: true },
    orderBy: { createdAt: 'asc' as const },
  },
} as const;

const PUBLIC_STATUSES: GameStatus[] = PUBLIC_GAME_STATUSES;

const RECRUITMENT_STATUSES: GameStatus[] = [GameStatus.OPEN, GameStatus.FULL];

/** Публічний список ігор — лише дозволені статуси; ігнорує DRAFT/CANCELLED з query. */
function resolvePublicListStatus(status?: GameStatus): GameStatus | { in: GameStatus[] } {
  if (status && PUBLIC_STATUSES.includes(status)) {
    return status;
  }
  return { in: PUBLIC_STATUSES };
}

function withOccupancy<T extends { status: GameStatus; maxPlayers: number | null; startsAt?: Date | null }>(
  game: T,
  approvedCount: number,
) {
  return {
    ...game,
    approvedCount,
    ...computeOccupancy(game.status, game.maxPlayers, approvedCount, game.startsAt),
    allowedStatusTransitions: allowedStatusTransitions(game.status),
  };
}

@Injectable()
export class GamesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploads: UploadsService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
  ) {}

  private cooldownDays(): number {
    return this.config.get<number>('REMOVAL_COOLDOWN_DAYS', DEFAULT_REMOVAL_COOLDOWN_DAYS);
  }

  private async recordEvent(
    tx: Prisma.TransactionClient,
    applicationId: string,
    actorId: string | null,
    fromStatus: GameApplicationStatus | null,
    toStatus: GameApplicationStatus,
  ) {
    await tx.gameApplicationEvent.create({
      data: { applicationId, actorId, fromStatus: fromStatus ?? undefined, toStatus },
    });
  }

  async list(query: GameQueryDto) {
    const { page = 1, limit = 12, status, gameSystemId, search, occupancy, isPaid, beginnerFriendly } = query;
    const skip = (page - 1) * limit;
    const occupancyIds = await this.idsForOccupancy(occupancy);

    const where: Prisma.GameWhereInput = {
      status: resolvePublicListStatus(status),
      ...(gameSystemId && { gameSystemId }),
      ...(isPaid !== undefined && { isPaid }),
      ...(beginnerFriendly !== undefined && { beginnerFriendly }),
      ...(occupancyIds && { id: { in: occupancyIds } }),
      ...(search && {
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const [orderedIds, total] = await Promise.all([
      this.sortedPublicIds(where, skip, limit),
      this.prisma.game.count({ where }),
    ]);

    const items = orderedIds.length
      ? await this.prisma.game.findMany({
          where: { id: { in: orderedIds } },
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
            timeZone: true,
            isPaid: true,
            priceMinor: true,
            currency: true,
            priceUnit: true,
            beginnerFriendly: true,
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
        })
      : [];

    const byId = new Map(items.map((item) => [item.id, item]));
    const orderedItems = orderedIds
      .map((id) => byId.get(id))
      .filter((item): item is (typeof items)[number] => Boolean(item));

    const mapped = orderedItems.map(({ applications, ...g }) => ({
      ...withOccupancy(g, applications.length),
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
        timeZone: true,
        isPaid: true,
        priceMinor: true,
        currency: true,
        priceUnit: true,
        beginnerFriendly: true,
        createdAt: true,
        updatedAt: true,
        master: {
          select: { id: true, displayName: true, avatarUrl: true },
        },
        gameSystem: {
          select: { id: true, slug: true, title: true },
        },
        applications: {
          where: { status: GameApplicationStatus.APPROVED },
          select: {
            id: true,
            status: true,
            user: { select: { id: true, displayName: true, avatarUrl: true } },
          },
          orderBy: { updatedAt: 'asc' },
        },
      },
    });
    if (!game || !PUBLIC_STATUSES.includes(game.status)) {
      throw new NotFoundException('Гру не знайдено');
    }
    const { applications, ...rest } = game;
    return { ...withOccupancy(rest, applications.length), applications };
  }

  async create(dto: CreateGameDto, user: UserPublic) {
    if (user.role !== UserRole.GAME_MASTER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Лише майстри можуть створювати ігри');
    }

    const slug = dto.slug?.trim() || generateSlug(dto.title);
    const existing = await this.prisma.game.findUnique({ where: { slug } });
    if (existing) throw new ConflictException(`Slug "${slug}" already exists`);

    if (dto.gameSystemId) {
      const sys = await this.prisma.gameSystem.findUnique({
        where: { id: dto.gameSystemId },
      });
      if (!sys) throw new NotFoundException('Game system not found');
    }

    const payment = normalizeGamePayment(dto);
    const status = dto.status ?? GameStatus.DRAFT;
    assertCreateStatus(status);

    const created = await this.prisma.game.create({
      data: {
        title: dto.title,
        slug,
        description: dto.description,
        status,
        maxPlayers: dto.maxPlayers,
        startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
        timeZone: normalizeTimeZone(dto.timeZone),
        masterId: user.id,
        gameSystemId: dto.gameSystemId || null,
        coverImageUrl: dto.coverImageUrl || null,
        isPaid: payment.isPaid,
        priceMinor: payment.priceMinor,
        currency: payment.currency,
        priceUnit: payment.priceUnit,
        beginnerFriendly: dto.beginnerFriendly ?? false,
        ...coverFocusCreateData(dto),
      },
      select: GAME_SELECT,
    });
    const { _count, ...rest } = created;
    return { ...withOccupancy(rest, _count.applications), approvedPlayers: [] };
  }

  async update(id: string, dto: UpdateGameDto, user: UserPublic) {
    const game = await this.findOwnedOrAdmin(id, user);

    if (dto.slug && dto.slug !== game.slug) {
      const clash = await this.prisma.game.findUnique({ where: { slug: dto.slug } });
      if (clash) throw new ConflictException(`Slug "${dto.slug}" already exists`);
    }

    if (dto.gameSystemId) {
      const sys = await this.prisma.gameSystem.findUnique({
        where: { id: dto.gameSystemId },
      });
      if (!sys) throw new NotFoundException('Game system not found');
    }

    const paymentTouched =
      dto.isPaid !== undefined ||
      dto.priceMinor !== undefined ||
      dto.currency !== undefined ||
      dto.priceUnit !== undefined;
    const payment = paymentTouched
      ? normalizeGamePayment(dto, {
          isPaid: game.isPaid,
          priceMinor: game.priceMinor,
          currency: game.currency,
          priceUnit: game.priceUnit,
        })
      : null;

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM "Game" WHERE id = ${id} FOR UPDATE`;
      const locked = await tx.game.findUnique({ where: { id } });
      if (!locked) throw new NotFoundException('Гру не знайдено');

      const approvedCount = await this.countApproved(tx, id);
      const nextMaxPlayers = dto.maxPlayers !== undefined ? dto.maxPlayers : locked.maxPlayers;
      assertCapacityNotBelowApproved(nextMaxPlayers, approvedCount);

      if (dto.status !== undefined) {
        assertStatusTransition(locked.status, dto.status);
        if (dto.status === GameStatus.OPEN && nextMaxPlayers != null && approvedCount >= nextMaxPlayers) {
          throw new ConflictException('Не можна відкрити набір: склад уже заповнений.');
        }
      }

      const requestedStatus = dto.status ?? locked.status;
      const syncedStatus = nextRecruitmentStatus({
        status: requestedStatus,
        maxPlayers: nextMaxPlayers ?? null,
        approvedCount,
        previousMaxPlayers: locked.maxPlayers,
        capacityIncreased:
          dto.maxPlayers !== undefined &&
          locked.maxPlayers != null &&
          dto.maxPlayers > locked.maxPlayers,
      });

      const updated = await tx.game.update({
        where: { id },
        data: {
          ...(dto.title !== undefined && { title: dto.title }),
          ...(dto.slug !== undefined && { slug: dto.slug }),
          ...(dto.description !== undefined && { description: dto.description }),
          status: syncedStatus,
          ...(dto.maxPlayers !== undefined && { maxPlayers: dto.maxPlayers }),
          ...(dto.startsAt !== undefined && {
            startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
          }),
          ...(dto.timeZone !== undefined && { timeZone: normalizeTimeZone(dto.timeZone) }),
          ...(dto.gameSystemId !== undefined && { gameSystemId: dto.gameSystemId || null }),
          ...(dto.coverImageUrl !== undefined && { coverImageUrl: dto.coverImageUrl || null }),
          ...(dto.beginnerFriendly !== undefined && { beginnerFriendly: dto.beginnerFriendly }),
          ...(payment && {
            isPaid: payment.isPaid,
            priceMinor: payment.priceMinor,
            currency: payment.currency,
            priceUnit: payment.priceUnit,
          }),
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
          timeZone: true,
          isPaid: true,
          priceMinor: true,
          currency: true,
          priceUnit: true,
          beginnerFriendly: true,
          createdAt: true,
          updatedAt: true,
          master: { select: { id: true, displayName: true, avatarUrl: true } },
          gameSystem: { select: { id: true, slug: true, title: true } },
        },
      });

      return withOccupancy(updated, approvedCount);
    });
  }

  async remove(id: string, user: UserPublic) {
    await this.findOwnedOrAdmin(id, user);
    const applicationCount = await this.prisma.gameApplication.count({ where: { gameId: id } });
    if (applicationCount > 0) {
      const current = await this.prisma.game.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Гру не знайдено');
      if (current.status !== GameStatus.CANCELLED && current.status !== GameStatus.FINISHED) {
        await this.prisma.game.update({
          where: { id },
          data: { status: GameStatus.CANCELLED },
        });
      }
      return;
    }
    await this.prisma.game.delete({ where: { id } });
  }

  async apply(gameId: string, user: UserPublic, dto: ApplyGameDto) {
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM "Game" WHERE id = ${gameId} FOR UPDATE`;
      const game = await tx.game.findUnique({ where: { id: gameId } });
      if (!game || !PUBLIC_STATUSES.includes(game.status)) {
        throw new NotFoundException('Гру не знайдено');
      }
      const approvedCount = await this.countApproved(tx, gameId);
      assertCanApply(game, approvedCount);
      if (game.masterId === user.id) {
        throw new ConflictException('Не можна подати заявку на власну гру');
      }

      const existing = await tx.gameApplication.findUnique({
        where: { gameId_userId: { gameId, userId: user.id } },
      });

      if (existing) {
        if (existing.status === GameApplicationStatus.PENDING) {
          throw new ConflictException('Ви вже подали заявку на цю гру');
        }
        if (existing.status === GameApplicationStatus.APPROVED) {
          throw new ConflictException('Вас уже схвалено для цієї гри');
        }
        if (
          existing.status === GameApplicationStatus.CANCELLED ||
          existing.status === GameApplicationStatus.REJECTED ||
          existing.status === GameApplicationStatus.REMOVED ||
          existing.status === GameApplicationStatus.LEFT
        ) {
          assertRemovalCooldownElapsed(
            existing.status,
            existing.removedAt ?? existing.updatedAt,
            new Date(),
            this.cooldownDays(),
          );
          const updated = await tx.gameApplication.update({
            where: { id: existing.id },
            data: {
              status: GameApplicationStatus.PENDING,
              message: dto.message ?? existing.message,
              removedAt: null,
            },
            select: { id: true, status: true, message: true, createdAt: true },
          });
          await this.recordEvent(tx, existing.id, user.id, existing.status, GameApplicationStatus.PENDING);
          return { application: updated, masterId: game.masterId, title: game.title, again: true };
        }
        throw new ConflictException('Ви вже подали заявку на цю гру');
      }

      try {
        const created = await tx.gameApplication.create({
          data: {
            gameId,
            userId: user.id,
            message: dto.message,
          },
          select: {
            id: true,
            status: true,
            message: true,
            createdAt: true,
          },
        });
        await this.recordEvent(tx, created.id, user.id, null, GameApplicationStatus.PENDING);
        return { application: created, masterId: game.masterId, title: game.title, again: false };
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException('Ви вже подали заявку на цю гру');
        }
        throw error;
      }
    });

    await this.notifications.notify(result.masterId, {
      type: 'APPLICATION_CREATED',
      title: 'Нова заявка',
      body: result.again
        ? `${user.displayName} знову подав заявку на «${result.title}».`
        : `${user.displayName} подав заявку на «${result.title}».`,
      href: `/my/games/${gameId}/applications`,
    });
    return result.application;
  }

  async updateApplication(
    gameId: string,
    appId: string,
    action: 'approve' | 'reject' | 'cancel',
    user: UserPublic,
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
      if (app.status !== GameApplicationStatus.PENDING) {
        throw new ConflictException('Скасувати можна лише заявку «Очікує рішення»');
      }
      const updated = await this.prisma.$transaction(async (tx) => {
        const row = await tx.gameApplication.update({
          where: { id: appId },
          data: { status: GameApplicationStatus.CANCELLED },
          select: APPLICATION_SELECT,
        });
        await this.recordEvent(tx, appId, user.id, app.status, GameApplicationStatus.CANCELLED);
        return row;
      });
      return updated;
    }

    if (app.game.masterId !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Ви не можете керувати цією грою');
    }

    if (action === 'reject') {
      if (app.status !== GameApplicationStatus.PENDING) {
        throw new ConflictException('Заявку можна відхилити лише у статусі «Очікує рішення».');
      }
      const updated = await this.prisma.$transaction(async (tx) => {
        const row = await tx.gameApplication.update({
          where: { id: appId },
          data: { status: GameApplicationStatus.REJECTED },
          select: APPLICATION_SELECT,
        });
        await this.recordEvent(tx, appId, user.id, app.status, GameApplicationStatus.REJECTED);
        return row;
      });
      await this.notifications.notify(app.userId, {
        type: 'APPLICATION_REJECTED',
        title: 'Заявку відхилено',
        body: `Майстер відхилив вашу заявку на «${app.game.title}».`,
        href: `/games/${app.game.slug}`,
      });
      return updated;
    }

    return this.prisma.$transaction(async (tx) => {
      // Спочатку блокуємо гру: усі паралельні схвалення цієї гри виконуються послідовно,
      // а статус заявки та кількість схвалених читаються вже під блокуванням.
      await tx.$executeRaw`SELECT id FROM "Game" WHERE id = ${gameId} FOR UPDATE`;

      const lockedApp = await tx.gameApplication.findFirst({
        where: { id: appId, gameId },
        include: { game: true },
      });
      if (!lockedApp) throw new NotFoundException('Заявку не знайдено');

      if (lockedApp.status !== GameApplicationStatus.PENDING) {
        throw new ConflictException('Заявку можна схвалити лише у статусі «Очікує рішення».');
      }

      const game = await tx.game.findUnique({ where: { id: gameId } });
      if (!game) throw new NotFoundException('Гру не знайдено');
      assertCanApprove(game.status);

      const approvedCount = await this.countApproved(tx, gameId);
      if (game.maxPlayers && approvedCount >= game.maxPlayers) {
        throw new ConflictException('У грі вже набрано максимальну кількість гравців.');
      }

      const updated = await tx.gameApplication.update({
        where: { id: appId },
        data: { status: GameApplicationStatus.APPROVED },
        select: APPLICATION_SELECT,
      });
      await this.recordEvent(tx, appId, user.id, lockedApp.status, GameApplicationStatus.APPROVED);

      const gameStatus = await this.syncRecruitmentStatus(tx, game);
      const newApprovedCount = approvedCount + 1;

      return {
        ...updated,
        notifyUserId: lockedApp.userId,
        gameTitle: game.title,
        gameSlug: game.slug,
        game: {
          status: gameStatus,
          approvedCount: newApprovedCount,
          maxPlayers: game.maxPlayers,
        },
      };
    }).then(async (result) => {
      await this.notifications.notify(result.notifyUserId, {
        type: 'APPLICATION_APPROVED',
        title: 'Заявку схвалено',
        body: `Вас прийнято до гри «${result.gameTitle}».`,
        href: `/games/${result.gameSlug}`,
      });
      const { notifyUserId: _notifyUserId, gameTitle: _gameTitle, gameSlug: _gameSlug, ...payload } = result;
      return payload;
    });
  }

  async removeApplication(gameId: string, appId: string, user: UserPublic) {
    const app = await this.prisma.gameApplication.findFirst({
      where: { id: appId, gameId },
      include: { game: true },
    });
    if (!app) throw new NotFoundException('Заявку не знайдено');

    if (app.game.masterId !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Ви не можете керувати цією грою');
    }

    return this.prisma.$transaction(async (tx) => {
      const lockedApp = await tx.gameApplication.findFirst({
        where: { id: appId, gameId },
        include: { game: true },
      });
      if (!lockedApp) throw new NotFoundException('Заявку не знайдено');

      if (lockedApp.status !== GameApplicationStatus.APPROVED) {
        throw new ConflictException('Можна виключити лише схваленого гравця.');
      }

      await tx.$executeRaw`SELECT id FROM "Game" WHERE id = ${gameId} FOR UPDATE`;

      const updated = await tx.gameApplication.update({
        where: { id: appId },
        data: { status: GameApplicationStatus.REMOVED, removedAt: new Date() },
        select: APPLICATION_SELECT,
      });
      await this.recordEvent(tx, appId, user.id, lockedApp.status, GameApplicationStatus.REMOVED);

      const game = await tx.game.findUnique({ where: { id: gameId } });
      if (!game) throw new NotFoundException('Гру не знайдено');

      const gameStatus = await this.syncRecruitmentStatus(tx, game, { seatFreed: true });
      const approvedCount = await this.countApproved(tx, gameId);

      return {
        ...updated,
        notifyUserId: lockedApp.userId,
        gameTitle: game.title,
        gameSlug: game.slug,
        game: {
          status: gameStatus,
          approvedCount,
          maxPlayers: game.maxPlayers,
        },
      };
    }).then(async (result) => {
      await this.notifications.notify(result.notifyUserId, {
        type: 'APPLICATION_REMOVED',
        title: 'Вас виключено з гри',
        body: `Майстер виключив вас із «${result.gameTitle}». Повторна заявка буде доступна після паузи.`,
        href: `/games/${result.gameSlug}`,
      });
      const { notifyUserId: _notifyUserId, gameTitle: _gameTitle, gameSlug: _gameSlug, ...payload } = result;
      return payload;
    });
  }

  async leaveGame(gameId: string, user: UserPublic) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM "Game" WHERE id = ${gameId} FOR UPDATE`;
      const game = await tx.game.findUnique({ where: { id: gameId } });
      if (!game) throw new NotFoundException('Гру не знайдено');
      const app = await tx.gameApplication.findUnique({
        where: { gameId_userId: { gameId, userId: user.id } },
      });
      if (!app) throw new NotFoundException('Заявку не знайдено');
      assertCanLeave(game.status, app.status);

      const updated = await tx.gameApplication.update({
        where: { id: app.id },
        data: { status: GameApplicationStatus.LEFT },
        select: APPLICATION_SELECT,
      });
      await this.recordEvent(tx, app.id, user.id, app.status, GameApplicationStatus.LEFT);
      const gameStatus = await this.syncRecruitmentStatus(tx, game, { seatFreed: true });
      const approvedCount = await this.countApproved(tx, gameId);
      return {
        ...updated,
        masterId: game.masterId,
        gameTitle: game.title,
        game: { status: gameStatus, approvedCount, maxPlayers: game.maxPlayers },
      };
    }).then(async (result) => {
      await this.notifications.notify(result.masterId, {
        type: 'PLAYER_LEFT',
        title: 'Гравець вийшов з гри',
        body: `${user.displayName} вийшов із «${result.gameTitle}».`,
        href: `/my/games/${gameId}/applications`,
      });
      const { masterId: _masterId, gameTitle: _gameTitle, ...payload } = result;
      return payload;
    });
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
        timeZone: true,
        isPaid: true,
        priceMinor: true,
        currency: true,
        priceUnit: true,
        beginnerFriendly: true,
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
        return { ...withOccupancy(g, approvedCount), pendingApplicationCount, applicationCount };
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
        timeZone: true,
        isPaid: true,
        priceMinor: true,
        currency: true,
        priceUnit: true,
        beginnerFriendly: true,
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
    const approvedCount = await this.prisma.gameApplication.count({
      where: { gameId: id, status: GameApplicationStatus.APPROVED },
    });
    return withOccupancy(game, approvedCount);
  }

  async listMyApplications(user: UserPublic) {
    return this.prisma.gameApplication.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        status: true,
        message: true,
        createdAt: true,
        updatedAt: true,
        removedAt: true,
        events: {
          select: { id: true, fromStatus: true, toStatus: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
        game: {
          select: {
            id: true,
            slug: true,
            title: true,
            status: true,
            startsAt: true,
            master: { select: { id: true, displayName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listGameApplications(gameId: string, user: UserPublic) {
    await this.findOwnedOrAdmin(gameId, user);

    return this.prisma.gameApplication.findMany({
      where: { gameId },
      select: APPLICATION_SELECT,
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async getMyApplicationForGame(gameId: string, user: UserPublic) {
    const app = await this.prisma.gameApplication.findUnique({
      where: { gameId_userId: { gameId, userId: user.id } },
      select: {
        id: true,
        status: true,
        message: true,
        createdAt: true,
        removedAt: true,
        events: {
          select: { id: true, fromStatus: true, toStatus: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    return { application: app };
  }

  async uploadCover(id: string, file: MultipartFile, user: UserPublic) {
    await this.findOwnedOrAdmin(id, user);
    const saved = await this.uploads.saveImage(file);
    const updated = await this.prisma.game.update({
      where: { id },
      data: { coverImageUrl: saved.url, ...COVER_FOCUS_DEFAULTS },
      select: GAME_SELECT,
    });
    const { _count, ...rest } = updated;
    return { ...withOccupancy(rest, _count.applications), upload: saved };
  }

  private async sortedPublicIds(
    where: Prisma.GameWhereInput,
    skip: number,
    limit: number,
  ): Promise<string[]> {
    const matching = await this.prisma.game.findMany({ where, select: { id: true } });
    if (matching.length === 0) return [];
    const ids = matching.map((row) => row.id);
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT g.id FROM "Game" g
      WHERE g.id IN (${Prisma.join(ids)})
      ORDER BY ${PUBLIC_GAME_ORDER_SQL}
      OFFSET ${skip} LIMIT ${limit}
    `);
    return rows.map((row) => row.id);
  }

  private async idsForOccupancy(occupancy?: OccupancyFilter): Promise<string[] | null> {
    if (!occupancy || occupancy === 'all') return null;

    const approved = Prisma.sql`(
      SELECT COUNT(*)::int FROM "GameApplication" ga
      WHERE ga."gameId" = g.id AND ga.status = 'APPROVED'
    )`;

    const notStarted = Prisma.sql`(g."startsAt" IS NULL OR g."startsAt" > (NOW() AT TIME ZONE 'UTC'))`;
    const condition =
      occupancy === 'available'
        ? Prisma.sql`g.status = 'OPEN' AND ${notStarted} AND (g."maxPlayers" IS NULL OR ${approved} < g."maxPlayers")`
        : occupancy === 'almost_full'
          ? Prisma.sql`g.status = 'OPEN' AND ${notStarted} AND g."maxPlayers" IS NOT NULL AND (g."maxPlayers" - ${approved}) BETWEEN 1 AND 2`
          : Prisma.sql`NOT (g.status = 'OPEN' AND ${notStarted} AND (g."maxPlayers" IS NULL OR ${approved} < g."maxPlayers"))`;

    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT g.id FROM "Game" g WHERE ${condition}
    `);
    return rows.map((row) => row.id);
  }

  private async countApproved(tx: Prisma.TransactionClient, gameId: string) {
    return tx.gameApplication.count({
      where: { gameId, status: GameApplicationStatus.APPROVED },
    });
  }

  private async syncRecruitmentStatus(
    tx: Prisma.TransactionClient,
    game: { id: string; status: GameStatus; maxPlayers: number | null },
    options: { seatFreed?: boolean } = {},
  ): Promise<GameStatus> {
    if (!game.maxPlayers || game.maxPlayers <= 0) return game.status;
    if (!RECRUITMENT_STATUSES.includes(game.status)) return game.status;

    const approvedCount = await this.countApproved(tx, game.id);
    let nextStatus = game.status;
    if (game.status === GameStatus.OPEN && approvedCount >= game.maxPlayers) {
      nextStatus = GameStatus.FULL;
    } else if (
      options.seatFreed &&
      game.status === GameStatus.FULL &&
      approvedCount < game.maxPlayers &&
      approvedCount + 1 >= game.maxPlayers
    ) {
      nextStatus = GameStatus.OPEN;
    }

    if (nextStatus !== game.status) {
      await tx.game.update({ where: { id: game.id }, data: { status: nextStatus } });
      return nextStatus;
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

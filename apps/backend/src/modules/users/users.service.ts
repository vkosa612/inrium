import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AdminActionType, GameEventType, Prisma, ReportTarget, UserRole, UserStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CommunityMembersService } from '../communities/community-members.service';
import { GamesService } from '../games/games.service';
import { AdminActionsService } from '../admin-actions/admin-actions.service';
import { closeReports } from '../moderation/reports.service';
import { USER_SELECT } from '../auth/user-select';
import type { UserPublic } from '../auth/types/auth-response.type';
import type { ChangePasswordDto } from './dto/change-password.dto';
import type { AdminUserQueryDto } from './dto/admin-user-query.dto';
import type { AdminUpdateRightsDto } from './dto/admin-update-rights.dto';
import type { DeleteAccountDto } from './dto/delete-account.dto';
import type { UpdateProfileDto } from './dto/update-profile.dto';

const DELETE_CONFIRMATION = 'ВИДАЛИТИ';

const ADMIN_USER_SELECT = { ...USER_SELECT, blockedAt: true, blockReason: true } as const;

type AdminUser = Prisma.UserGetPayload<{ select: typeof ADMIN_USER_SELECT }>;

/** Права поверх ролі та їхні записи в журналі. */
const RIGHTS = [
  { right: 'isModerator', granted: AdminActionType.MODERATOR_GRANTED, revoked: AdminActionType.MODERATOR_REVOKED },
  { right: 'isAuthor', granted: AdminActionType.AUTHOR_GRANTED, revoked: AdminActionType.AUTHOR_REVOKED },
] as const;

const PUBLIC_PROFILE_SELECT = {
  id: true,
  displayName: true,
  role: true,
  avatarUrl: true,
  bio: true,
  createdAt: true,
} as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly games: GamesService,
    private readonly communities: CommunityMembersService,
    private readonly actions: AdminActionsService,
  ) {}

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<UserPublic> {
    const data: Prisma.UserUpdateInput = {};

    if (dto.displayName !== undefined) data.displayName = dto.displayName.trim();
    if (dto.bio !== undefined) data.bio = dto.bio.trim() || null;
    if (dto.avatarUrl !== undefined) {
      const url = dto.avatarUrl.trim();
      if (url && !url.startsWith('http://') && !url.startsWith('https://') && !url.startsWith('/uploads/')) {
        throw new BadRequestException('Аватар має бути посиланням http(s) або шляхом /uploads/');
      }
      data.avatarUrl = url || null;
    }

    if (typeof dto.gameEmailsEnabled === 'boolean') data.gameEmailsEnabled = dto.gameEmailsEnabled;

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Немає полів для оновлення');
    }

    return this.prisma.user.update({
      where: { id: userId },
      data,
      select: USER_SELECT,
    });
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<{ message: string }> {
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('Новий пароль має відрізнятися від поточного');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (!user) throw new UnauthorizedException('Користувача не знайдено');

    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Невірний поточний пароль');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 10);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash },
      }),
      this.prisma.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return { message: 'Пароль змінено. Увійдіть знову.' };
  }

  async deleteAccount(userId: string, dto: DeleteAccountDto): Promise<{ message: string }> {
    if (dto.confirmation !== DELETE_CONFIRMATION) {
      throw new BadRequestException('Для підтвердження введіть ВИДАЛИТИ');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (!user) throw new NotFoundException('Користувача не знайдено');

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('Невірний поточний пароль');
    }

    await this.prisma.$transaction(
      async (tx) => {
        await this.lockAccountChanges(tx);
        const [locked] = await tx.$queryRaw<Array<{ role: UserRole; status: UserStatus }>>`
          SELECT role, status FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
        if (locked?.status !== UserStatus.ACTIVE) throw new NotFoundException('Користувача не знайдено');

        if (locked.role === UserRole.ADMIN) {
          const adminCount = await tx.user.count({
            where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE },
          });
          if (adminCount <= 1) {
            throw new BadRequestException('Неможливо видалити останнього адміністратора.');
          }
        }

        await this.games.releaseAccount(tx, userId);
        await this.communities.releaseAccount(tx, userId);
        await this.erasePersonalData(tx, userId);
      },
      { maxWait: 10_000, timeout: 30_000 },
    );

    return { message: 'Акаунт видалено.' };
  }

  accountDeletionPreview(userId: string) {
    return this.games.accountDeletionPreview(userId);
  }

  /** Рядок користувача лишається без персональних даних: на нього посилаються ігри та заявки інших людей. */
  private async erasePersonalData(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.session.deleteMany({ where: { userId } });
    await tx.bookmark.deleteMany({ where: { userId } });
    await tx.notification.deleteMany({ where: { recipientId: userId } });
    await tx.contentItem.updateMany({ where: { authorId: userId }, data: { authorId: null } });
    await tx.gameApplication.updateMany({ where: { userId }, data: { message: null } });
    await tx.report.updateMany({ where: { reporterId: userId }, data: { comment: null } });
    await tx.report.updateMany({
      where: { targetType: ReportTarget.USER, targetId: userId },
      data: { snapshot: Prisma.DbNull },
    });
    await tx.gameEvent.updateMany({
      where: { type: GameEventType.APPLICATION_SUBMITTED, application: { userId } },
      data: { note: null },
    });
    await tx.user.update({
      where: { id: userId },
      data: {
        // Домен .invalid зарезервований і не існує; справжня пошта звільняється для нової реєстрації.
        email: `deleted-${userId}@deleted.invalid`,
        displayName: 'Видалений користувач',
        passwordHash: '!',
        avatarUrl: null,
        bio: null,
        role: UserRole.PLAYER,
        isModerator: false,
        isAuthor: false,
        status: UserStatus.DELETED,
        emailVerified: false,
        emailVerificationToken: null,
        emailVerificationExpiresAt: null,
        passwordResetToken: null,
        passwordResetExpiresAt: null,
      },
    });
  }

  async getPublicProfile(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id, status: UserStatus.ACTIVE },
      select: PUBLIC_PROFILE_SELECT,
    });
    if (!user) throw new NotFoundException('Користувача не знайдено');
    return user;
  }

  async adminList({ page = 1, limit = 20, search, status }: AdminUserQueryDto) {
    const skip = (page - 1) * limit;
    const term = search?.trim();
    const where: Prisma.UserWhereInput = {
      status: status ?? { not: UserStatus.DELETED },
      ...(term && {
        OR: [
          { email: { contains: term, mode: 'insensitive' } },
          { displayName: { contains: term, mode: 'insensitive' } },
        ],
      }),
    };

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: ADMIN_USER_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPrevPage: page > 1,
    };
  }

  async adminUpdateRole(actor: UserPublic, userId: string, role: UserRole): Promise<AdminUser> {
    return this.changeAccount(actor, userId, async (tx, before) => {
      if (before.role === role) return {};
      await this.actions.record(tx, {
        type: AdminActionType.ROLE_CHANGED,
        actorId: actor.id,
        target: { type: 'USER', id: userId },
        before: { role: before.role },
        after: { role },
      });
      return { role };
    });
  }

  async adminUpdateRights(actor: UserPublic, userId: string, dto: AdminUpdateRightsDto): Promise<AdminUser> {
    if (dto.isModerator === undefined && dto.isAuthor === undefined) {
      throw new BadRequestException('Немає прав для зміни');
    }
    return this.changeAccount(actor, userId, async (tx, before) => {
      const data: Prisma.UserUpdateInput = {};
      for (const { right, granted, revoked } of RIGHTS) {
        const value = dto[right];
        if (value === undefined || value === before[right]) continue;
        data[right] = value;
        await this.actions.record(tx, {
          type: value ? granted : revoked,
          actorId: actor.id,
          target: { type: 'USER', id: userId },
        });
      }
      return data;
    });
  }

  blockPreview(userId: string) {
    return this.games.blockPreview(userId);
  }

  async block(actor: UserPublic, userId: string, reason: string): Promise<AdminUser> {
    return this.changeAccount(actor, userId, async (tx, before) => {
      if (before.status === UserStatus.BLOCKED) throw new ConflictException('Акаунт уже заблоковано');
      if (before.role === UserRole.ADMIN) {
        throw new ConflictException('Спочатку заберіть у цієї людини роль адміністратора');
      }
      await this.games.suspendAccount(tx, userId, actor.id);
      await this.communities.suspendAccount(tx, userId, actor.id);
      await closeReports(tx, { targetType: ReportTarget.USER, targetId: userId }, actor.id, true);
      await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.actions.record(tx, {
        type: AdminActionType.USER_BLOCKED,
        actorId: actor.id,
        target: { type: 'USER', id: userId },
        reason,
      });
      return { status: UserStatus.BLOCKED, blockedAt: new Date(), blockReason: reason };
    });
  }

  /** Повертає лише вхід: скасовані ігри й відкликані заявки не відновлюються. */
  async unblock(actor: UserPublic, userId: string): Promise<AdminUser> {
    return this.changeAccount(actor, userId, async (tx, before) => {
      if (before.status !== UserStatus.BLOCKED) throw new ConflictException('Акаунт не заблоковано');
      await this.actions.record(tx, {
        type: AdminActionType.USER_UNBLOCKED,
        actorId: actor.id,
        target: { type: 'USER', id: userId },
        before: { reason: before.blockReason },
      });
      return { status: UserStatus.ACTIVE, blockedAt: null, blockReason: null };
    });
  }

  /**
   * Зміна чужого акаунта адміном. Себе змінити не можна, а роль того, хто діє, перечитується під спільним
   * блокуванням: тому після будь-яких одночасних дій лишається щонайменше один адміністратор.
   */
  private async changeAccount(
    actor: UserPublic,
    userId: string,
    change: (tx: Prisma.TransactionClient, before: AdminUser) => Promise<Prisma.UserUpdateInput>,
  ): Promise<AdminUser> {
    if (actor.id === userId) {
      throw new ForbiddenException('Змінити власний акаунт тут не можна. Попросіть іншого адміністратора.');
    }
    return this.prisma.$transaction(
      async (tx) => {
        await this.lockAccountChanges(tx);
        const admin = await tx.user.findUnique({
          where: { id: actor.id, role: UserRole.ADMIN, status: UserStatus.ACTIVE },
          select: { id: true },
        });
        if (!admin) throw new ForbiddenException('Ви більше не адміністратор');

        await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
        const before = await tx.user.findUnique({ where: { id: userId }, select: ADMIN_USER_SELECT });
        if (!before || before.status === UserStatus.DELETED) {
          throw new NotFoundException('Користувача не знайдено');
        }
        return tx.user.update({ where: { id: userId }, data: await change(tx, before), select: ADMIN_USER_SELECT });
      },
      { maxWait: 10_000, timeout: 30_000 },
    );
  }

  /**
   * Ролі, права, блокування й видалення акаунтів ідуть по одному. Інакше двоє адмінів могли б одночасно
   * зняти роль одне з одного, а дві дії, що зачіпають багато ігор, чекали б одна одну.
   * Той самий ключ у scripts/grant-admin.ts.
   */
  private async lockAccountChanges(tx: Prisma.TransactionClient): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('account-changes'))`;
  }
}

import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AdminActionType,
  CommunityEventType,
  CommunityMemberStatus,
  GameReviewStatus,
  Prisma,
  UserRole,
  UserStatus,
  type Community,
  type CommunityMember,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminActionsService } from '../admin-actions/admin-actions.service';
import type { UserPublic } from '../auth/types/auth-response.type';
import { CommunityEventsService } from './community-events.service';
import { ACTIVE_ADMIN_WHERE, isPublicCommunity } from './community-visibility';
import type { CommunityMembersQueryDto } from './dto/community-members-query.dto';

const JOINED: CommunityMemberStatus[] = [CommunityMemberStatus.PENDING, CommunityMemberStatus.MEMBER];

/** Хто належить до спільноти: заявки, рішення, вихід і право адміна спільноти. */
@Injectable()
export class CommunityMembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: CommunityEventsService,
    private readonly actions: AdminActionsService,
  ) {}

  // ── Людина ─────────────────────────────────────────────────────────────────

  async myMembership(communityId: string, user: UserPublic) {
    const membership = await this.prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId: user.id } },
      select: { status: true, isAdmin: true },
    });
    return { membership };
  }

  /** Спільноти людини: де вона учасник або чекає рішення, та її заявки на нові спільноти. */
  async listMine(user: UserPublic) {
    const [memberships, proposals] = await Promise.all([
      this.prisma.communityMember.findMany({
        where: {
          userId: user.id,
          status: { in: JOINED },
          community: { reviewStatus: GameReviewStatus.APPROVED },
        },
        select: {
          status: true,
          isAdmin: true,
          community: {
            select: {
              id: true,
              slug: true,
              name: true,
              isPublished: true,
              _count: { select: { members: { where: { status: CommunityMemberStatus.PENDING } } } },
            },
          },
        },
        orderBy: { community: { name: 'asc' } },
      }),
      this.prisma.community.findMany({
        where: { proposedById: user.id, reviewStatus: { not: GameReviewStatus.APPROVED } },
        select: { id: true, name: true, reviewStatus: true, reviewReason: true },
      }),
    ]);
    return {
      memberships: memberships.map(({ community: { _count, ...community }, ...membership }) => ({
        ...membership,
        community,
        // Скільки людей чекає, видно лише тим, хто приймає рішення.
        pendingCount: membership.isAdmin ? _count.members : 0,
      })),
      proposals,
    };
  }

  async join(communityId: string, user: UserPublic, message?: string) {
    return this.prisma.$transaction(async (tx) => {
      // Блокування рядка користувача впорядковує його ж одночасні заявки й блокування акаунта.
      const [account] = await tx.$queryRaw<Array<{ status: UserStatus }>>`
        SELECT status FROM "User" WHERE id = ${user.id} FOR NO KEY UPDATE`;
      if (account?.status !== UserStatus.ACTIVE) throw new UnauthorizedException('Обліковий запис неактивний');

      const community = await this.lockCommunity(tx, communityId);
      if (!isPublicCommunity(community)) throw new NotFoundException('Спільноту не знайдено');
      const admins = await tx.communityMember.count({ where: { communityId, ...ACTIVE_ADMIN_WHERE } });
      if (!admins) throw new ConflictException('Зараз у цій спільноті ніхто не приймає заявки');

      const key = { communityId_userId: { communityId, userId: user.id } };
      const existing = await tx.communityMember.findUnique({ where: key });
      if (existing && JOINED.includes(existing.status)) {
        throw new ConflictException(
          existing.status === CommunityMemberStatus.MEMBER ? 'Ви вже в цій спільноті' : 'Ви вже подали заявку',
        );
      }

      const data = { status: CommunityMemberStatus.PENDING, message: message?.trim() || null };
      const membership = await tx.communityMember.upsert({
        where: key,
        create: { communityId, userId: user.id, ...data },
        update: data,
        select: { status: true, isAdmin: true },
      });
      await this.events.record(tx, {
        type: CommunityEventType.JOIN_REQUESTED,
        communityId,
        actorId: user.id,
        userId: user.id,
        note: data.message,
      });
      return { membership };
    });
  }

  /** Відкликає заявку, яка ще чекає, або виводить зі спільноти. */
  async leave(communityId: string, user: UserPublic) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockCommunity(tx, communityId);
      const member = await this.lockMember(tx, communityId, user.id);
      if (!member || !JOINED.includes(member.status)) throw new ConflictException('Ви не в цій спільноті');
      const isMember = member.status === CommunityMemberStatus.MEMBER;
      const membership = await tx.communityMember.update({
        where: { id: member.id },
        data: { status: isMember ? CommunityMemberStatus.LEFT : CommunityMemberStatus.WITHDRAWN, isAdmin: false },
        select: { status: true, isAdmin: true },
      });
      await this.events.record(tx, {
        type: isMember ? CommunityEventType.MEMBER_LEFT : CommunityEventType.JOIN_WITHDRAWN,
        communityId,
        actorId: user.id,
        userId: user.id,
      });
      return { membership };
    });
  }

  // ── Адмін спільноти ────────────────────────────────────────────────────────

  /** Адмін цієї спільноти або адмін сайту. Перечитує право з бази, тож забране право перестає діяти одразу. */
  async assertManages(db: Prisma.TransactionClient, community: Pick<Community, 'id' | 'reviewStatus'>, user: UserPublic) {
    if (community.reviewStatus !== GameReviewStatus.APPROVED) throw new NotFoundException('Спільноту не знайдено');
    if (user.role === UserRole.ADMIN) return;
    const admin = await db.communityMember.findFirst({
      where: { communityId: community.id, userId: user.id, ...ACTIVE_ADMIN_WHERE },
      select: { id: true },
    });
    if (!admin) throw new ForbiddenException('Ви не адмін цієї спільноти');
  }

  async list(communityId: string, user: UserPublic, query: CommunityMembersQueryDto) {
    const { page = 1, limit = 20, status = CommunityMemberStatus.MEMBER } = query;
    const community = await this.prisma.community.findUnique({ where: { id: communityId } });
    if (!community) throw new NotFoundException('Спільноту не знайдено');
    await this.assertManages(this.prisma, community, user);

    const term = query.search?.trim();
    const where: Prisma.CommunityMemberWhereInput = {
      communityId,
      status,
      user: { status: UserStatus.ACTIVE, ...(term && { displayName: { contains: term, mode: 'insensitive' } }) },
    };
    const waiting = status === CommunityMemberStatus.PENDING;
    const [rows, total] = await Promise.all([
      this.prisma.communityMember.findMany({
        where,
        select: {
          status: true,
          isAdmin: true,
          message: true,
          updatedAt: true,
          user: { select: { id: true, displayName: true, avatarUrl: true } },
        },
        // Заявки: спершу ті, що чекають найдовше. Люди: спершу адміни.
        orderBy: waiting
          ? [{ updatedAt: 'asc' }, { id: 'asc' }]
          : [{ isAdmin: 'desc' }, { user: { displayName: 'asc' } }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.communityMember.count({ where }),
    ]);
    const items = rows.map(({ message, ...row }) => ({ ...row, message: waiting ? message : null }));
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  approve(communityId: string, userId: string, actor: UserPublic) {
    return this.decide(communityId, userId, actor, {
      from: CommunityMemberStatus.PENDING,
      to: CommunityMemberStatus.MEMBER,
      event: CommunityEventType.JOIN_APPROVED,
    });
  }

  reject(communityId: string, userId: string, actor: UserPublic, reason?: string) {
    return this.decide(communityId, userId, actor, {
      from: CommunityMemberStatus.PENDING,
      to: CommunityMemberStatus.REJECTED,
      event: CommunityEventType.JOIN_REJECTED,
      reason,
    });
  }

  remove(communityId: string, userId: string, actor: UserPublic, reason?: string) {
    return this.decide(communityId, userId, actor, {
      from: CommunityMemberStatus.MEMBER,
      to: CommunityMemberStatus.REMOVED,
      event: CommunityEventType.MEMBER_REMOVED,
      reason,
    });
  }

  private async decide(
    communityId: string,
    userId: string,
    actor: UserPublic,
    change: { from: CommunityMemberStatus; to: CommunityMemberStatus; event: CommunityEventType; reason?: string },
  ) {
    return this.prisma.$transaction(async (tx) => {
      const community = await this.lockCommunity(tx, communityId);
      await this.assertManages(tx, community, actor);
      const member = await this.lockMember(tx, communityId, userId);
      if (!member || member.status !== change.from) {
        throw new ConflictException(
          change.from === CommunityMemberStatus.PENDING
            ? 'Ця заявка вже не чекає на рішення. Оновіть сторінку.'
            : 'Цієї людини вже немає в спільноті. Оновіть сторінку.',
        );
      }
      if (member.isAdmin) throw new ConflictException('Адміна спільноти може виключити лише адмін сайту: спершу треба забрати право');
      await tx.communityMember.update({ where: { id: member.id }, data: { status: change.to } });
      await this.events.record(tx, {
        type: change.event,
        communityId,
        actorId: actor.id,
        userId,
        note: change.reason,
      });
      return { status: change.to };
    });
  }

  // ── Адмін сайту ────────────────────────────────────────────────────────────

  async grantAdmin(communityId: string, userId: string, actor: UserPublic) {
    return this.prisma.$transaction(async (tx) => {
      const [account] = await tx.$queryRaw<Array<{ status: UserStatus }>>`
        SELECT status FROM "User" WHERE id = ${userId} FOR SHARE`;
      if (account?.status !== UserStatus.ACTIVE) throw new NotFoundException('Активного користувача не знайдено');
      const community = await this.lockCommunity(tx, communityId, true);
      if (community.reviewStatus !== GameReviewStatus.APPROVED) {
        throw new ConflictException('Спершу схваліть спільноту');
      }
      const member = await this.lockMember(tx, communityId, userId);
      if (member?.isAdmin) throw new ConflictException('Ця людина вже адмін спільноти');
      await this.makeAdmin(tx, communityId, userId);
      await this.recordRight(tx, true, community, userId, actor);
      return { isAdmin: true };
    });
  }

  /** Людина лишається учасником. */
  async revokeAdmin(communityId: string, userId: string, actor: UserPublic) {
    return this.prisma.$transaction(async (tx) => {
      const community = await this.lockCommunity(tx, communityId, true);
      const member = await this.lockMember(tx, communityId, userId);
      if (!member?.isAdmin) throw new ConflictException('Ця людина вже не адмін спільноти');
      await tx.communityMember.update({ where: { id: member.id }, data: { isAdmin: false } });
      await this.recordRight(tx, false, community, userId, actor);
      return { isAdmin: false };
    });
  }

  async makeAdmin(tx: Prisma.TransactionClient, communityId: string, userId: string): Promise<void> {
    const data = { status: CommunityMemberStatus.MEMBER, isAdmin: true };
    await tx.communityMember.upsert({
      where: { communityId_userId: { communityId, userId } },
      create: { communityId, userId, ...data },
      update: data,
    });
  }

  private async recordRight(
    tx: Prisma.TransactionClient,
    granted: boolean,
    community: Community,
    userId: string,
    actor: UserPublic,
  ): Promise<void> {
    const type = granted ? 'COMMUNITY_ADMIN_GRANTED' : 'COMMUNITY_ADMIN_REVOKED';
    await this.events.record(tx, { type: CommunityEventType[type], communityId: community.id, actorId: actor.id, userId });
    await this.actions.record(tx, {
      type: AdminActionType[type],
      actorId: actor.id,
      target: { type: 'USER', id: userId },
      after: { community: community.name },
    });
  }

  // ── Життя акаунта ──────────────────────────────────────────────────────────

  /** Блокування: заявки відкликаються, членство чекає на розблокування. Рядок користувача вже заблоковано. */
  async suspendAccount(tx: Prisma.TransactionClient, userId: string, actorId: string): Promise<void> {
    const withdrawn = await tx.communityMember.updateManyAndReturn({
      where: { userId, status: CommunityMemberStatus.PENDING },
      data: { status: CommunityMemberStatus.WITHDRAWN },
      select: { communityId: true },
    });
    for (const { communityId } of withdrawn) {
      await this.events.record(tx, { type: CommunityEventType.JOIN_WITHDRAWN, communityId, actorId, userId });
    }
  }

  /** Видалення акаунта: членство, тексти заявок і ще не схвалені спільноти зникають. */
  async releaseAccount(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.communityMember.deleteMany({ where: { userId } });
    await tx.communityEvent.updateMany({
      where: { userId, type: CommunityEventType.JOIN_REQUESTED },
      data: { note: null },
    });
    await tx.community.deleteMany({
      where: { proposedById: userId, reviewStatus: { not: GameReviewStatus.APPROVED } },
    });
  }

  // ── Блокування рядків ──────────────────────────────────────────────────────

  /** exclusive — коли змінюються права: рішення адміна, у якого саме забирають право, дочекається зміни. */
  async lockCommunity(tx: Prisma.TransactionClient, id: string, exclusive = false): Promise<Community> {
    await tx.$executeRaw`SELECT id FROM "Community" WHERE id = ${id} ${exclusive ? Prisma.sql`FOR NO KEY UPDATE` : Prisma.sql`FOR SHARE`}`;
    const community = await tx.community.findUnique({ where: { id } });
    if (!community) throw new NotFoundException('Спільноту не знайдено');
    return community;
  }

  private async lockMember(tx: Prisma.TransactionClient, communityId: string, userId: string): Promise<CommunityMember | null> {
    await tx.$executeRaw`
      SELECT id FROM "CommunityMember" WHERE "communityId" = ${communityId} AND "userId" = ${userId} FOR UPDATE`;
    return tx.communityMember.findUnique({ where: { communityId_userId: { communityId, userId } } });
  }
}

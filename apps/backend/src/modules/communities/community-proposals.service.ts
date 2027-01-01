import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import {
  AdminActionType,
  CommunityEventType,
  GameReviewStatus,
  UserStatus,
  type Community,
  type Prisma,
} from '@prisma/client';
import { COVER_FOCUS_SELECT, coverFocusUpdateData } from '../../common/dto/cover-focus.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminActionsService } from '../admin-actions/admin-actions.service';
import type { UserPublic } from '../auth/types/auth-response.type';
import { generateSlug } from '../content/utils/slug.util';
import type { PageQueryDto } from '../moderation/dto/page-query.dto';
import { CommunityEventsService } from './community-events.service';
import { CommunityMembersService } from './community-members.service';
import { PROPOSAL_QUEUE_WHERE } from './community-visibility';
import type { CommunityProposalDto } from './dto/community-proposal.dto';

const PROPOSAL_SELECT = {
  id: true,
  slug: true,
  name: true,
  description: true,
  coverImageUrl: true,
  ...COVER_FOCUS_SELECT,
  reviewStatus: true,
  reviewReason: true,
  updatedAt: true,
} as const;

/** Спільноти, які пропонують користувачі. До схвалення їх бачать лише автор і адміни сайту. */
@Injectable()
export class CommunityProposalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: CommunityEventsService,
    private readonly members: CommunityMembersService,
    private readonly actions: AdminActionsService,
  ) {}

  async create(dto: CommunityProposalDto, user: UserPublic) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockAuthor(tx, user.id);
      const open = await tx.community.findFirst({
        where: { proposedById: user.id, reviewStatus: { not: GameReviewStatus.APPROVED } },
        select: { id: true },
      });
      if (open) throw new ConflictException('Ви вже запропонували спільноту. Дочекайтеся рішення щодо неї.');

      const community = await tx.community.create({
        data: {
          name: dto.name,
          slug: await this.freeSlug(tx, dto.name),
          description: dto.description,
          reviewStatus: GameReviewStatus.PENDING,
          // Публікує лише схвалення.
          isPublished: false,
          proposedById: user.id,
        },
        select: PROPOSAL_SELECT,
      });
      await this.recordProposed(tx, community.id, user);
      return community;
    });
  }

  async findOwn(id: string, user: UserPublic) {
    const proposal = await this.prisma.community.findFirst({
      where: { id, proposedById: user.id, reviewStatus: { not: GameReviewStatus.APPROVED } },
      select: PROPOSAL_SELECT,
    });
    if (!proposal) throw new NotFoundException('Заявку не знайдено');
    return proposal;
  }

  /** Виправлена заявка знову стає в чергу. */
  async update(id: string, dto: CommunityProposalDto, user: UserPublic) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockAuthor(tx, user.id);
      const before = await this.members.lockCommunity(tx, id, true);
      this.assertOwnOpen(before, user);
      const updated = await tx.community.update({
        where: { id },
        data: {
          name: dto.name,
          ...(dto.name !== before.name && { slug: await this.freeSlug(tx, dto.name, id) }),
          description: dto.description,
          ...(dto.coverImageUrl === '' && { coverImageUrl: null }),
          ...coverFocusUpdateData(dto, { imageCleared: dto.coverImageUrl === '' }),
          reviewStatus: GameReviewStatus.PENDING,
          reviewReason: null,
        },
        select: PROPOSAL_SELECT,
      });
      if (before.reviewStatus === GameReviewStatus.RETURNED) await this.recordProposed(tx, id, user);
      return updated;
    });
  }

  assertOwnOpen(community: Community, user: UserPublic): void {
    if (community.proposedById !== user.id) throw new ForbiddenException('Це не ваша заявка');
    if (community.reviewStatus === GameReviewStatus.APPROVED) {
      throw new ConflictException('Спільноту вже схвалено. Змінити її можна на сторінці керування.');
    }
  }

  async queue({ page = 1, limit = 20 }: PageQueryDto) {
    const [items, total] = await Promise.all([
      this.prisma.community.findMany({
        where: PROPOSAL_QUEUE_WHERE,
        select: { ...PROPOSAL_SELECT, proposedBy: { select: { id: true, displayName: true } } },
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.community.count({ where: PROPOSAL_QUEUE_WHERE }),
    ]);
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  /** Публікує спільноту і робить автора її першим адміном. */
  async approve(id: string, seenUpdatedAt: string, actor: UserPublic) {
    await this.decide(id, AdminActionType.COMMUNITY_APPROVED, actor, undefined, async (tx, community, authorId) => {
      if (community.updatedAt.getTime() !== new Date(seenUpdatedAt).getTime()) {
        throw new ConflictException('Заявку щойно змінили. Оновіть сторінку й перегляньте її ще раз.');
      }
      await tx.community.update({
        where: { id },
        data: { reviewStatus: GameReviewStatus.APPROVED, reviewReason: null, isPublished: true },
      });
      await this.members.makeAdmin(tx, id, authorId);
    });
  }

  async sendBack(id: string, reason: string, actor: UserPublic) {
    await this.decide(id, AdminActionType.COMMUNITY_RETURNED, actor, reason, async (tx) => {
      await tx.community.update({
        where: { id },
        data: { reviewStatus: GameReviewStatus.RETURNED, reviewReason: reason },
      });
    });
  }

  private async decide(
    id: string,
    type: 'COMMUNITY_APPROVED' | 'COMMUNITY_RETURNED',
    actor: UserPublic,
    reason: string | undefined,
    change: (tx: Prisma.TransactionClient, community: Community, authorId: string) => Promise<void>,
  ): Promise<void> {
    const proposal = await this.prisma.community.findUnique({ where: { id }, select: { proposedById: true } });
    if (!proposal) throw new NotFoundException('Заявку не знайдено');
    await this.prisma.$transaction(async (tx) => {
      const authorId = proposal.proposedById;
      // Рядок користувача блокується раніше за спільноту, як і в решті дій.
      if (authorId) await this.lockAuthor(tx, authorId, 'Автора заявки заблоковано або видалено');
      const community = await this.members.lockCommunity(tx, id, true);
      if (community.reviewStatus !== GameReviewStatus.PENDING || !authorId) {
        throw new ConflictException('Ця заявка вже не чекає на рішення.');
      }
      await change(tx, community, authorId);
      await this.events.record(tx, {
        type: CommunityEventType[type],
        communityId: id,
        actorId: actor.id,
        userId: authorId,
        note: reason,
      });
      await this.actions.record(tx, {
        type,
        actorId: actor.id,
        target: { type: 'COMMUNITY', id, title: community.name },
        reason,
      });
    });
  }

  private recordProposed(tx: Prisma.TransactionClient, communityId: string, user: UserPublic) {
    return this.events.record(tx, {
      type: CommunityEventType.COMMUNITY_PROPOSED,
      communityId,
      actorId: user.id,
      userId: user.id,
    });
  }

  /** Одна відкрита заявка на людину: одночасні запити однієї людини йдуть по черзі. */
  private async lockAuthor(tx: Prisma.TransactionClient, userId: string, inactive?: string): Promise<void> {
    const [account] = await tx.$queryRaw<Array<{ status: UserStatus }>>`
      SELECT status FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
    if (account?.status === UserStatus.ACTIVE) return;
    if (inactive) throw new ConflictException(inactive);
    throw new UnauthorizedException('Обліковий запис неактивний');
  }

  /** Адреса з назви. Автор її не обирає, тому зайняту доповнюємо номером. */
  private async freeSlug(tx: Prisma.TransactionClient, name: string, ownId?: string): Promise<string> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('community-slug'))`;
    const base = generateSlug(name) || 'spilnota';
    const taken = await tx.community.findMany({
      where: { slug: { startsWith: base }, ...(ownId && { id: { not: ownId } }) },
      select: { slug: true },
    });
    const slugs = new Set(taken.map((c) => c.slug));
    let slug = base;
    for (let n = 2; slugs.has(slug); n += 1) slug = `${base}-${n}`;
    return slug;
  }
}

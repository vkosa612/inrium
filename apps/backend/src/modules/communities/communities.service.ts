import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AdminActionType, CommunityEventType, CommunityMemberStatus, GameReviewStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { generateSlug } from '../content/utils/slug.util';
import type { CreateCommunityDto } from './dto/create-community.dto';
import type { CommunityQueryDto } from './dto/community-query.dto';
import type { UpdateCommunityDto } from './dto/update-community.dto';
import {
  COVER_FOCUS_SELECT,
  coverFocusCreateData,
  coverFocusUpdateData,
  isClearedImageUrl,
  COVER_FOCUS_DEFAULTS,
} from '../../common/dto/cover-focus.dto';
import type { MultipartFile } from '@fastify/multipart';
import { AdminActionsService } from '../admin-actions/admin-actions.service';
import type { UserPublic } from '../auth/types/auth-response.type';
import { UploadsService } from '../uploads/uploads.service';
import { CommunityEventsService } from './community-events.service';
import { CommunityMembersService } from './community-members.service';
import { CommunityProposalsService } from './community-proposals.service';
import { ACTIVE_ADMIN_WHERE, ACTIVE_MEMBER_WHERE, PUBLIC_COMMUNITY_WHERE } from './community-visibility';
import type { CommunityPageDto } from './dto/community-proposal.dto';

const COMMUNITY_SELECT = {
  id: true,
  name: true,
  slug: true,
  description: true,
  coverImageUrl: true,
  ...COVER_FOCUS_SELECT,
  isPublished: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** Публічні дані: лише кількість людей, без імен. */
const PUBLIC_SELECT = {
  ...COMMUNITY_SELECT,
  _count: { select: { members: { where: ACTIVE_MEMBER_WHERE } } },
} satisfies Prisma.CommunitySelect;

function withMemberCount<T extends { _count: { members: number } }>({ _count, ...community }: T) {
  return { ...community, memberCount: _count.members };
}

@Injectable()
export class CommunitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploads: UploadsService,
    private readonly members: CommunityMembersService,
    private readonly proposals: CommunityProposalsService,
    private readonly events: CommunityEventsService,
    private readonly actions: AdminActionsService,
  ) {}

  async adminList() {
    const communities = await this.prisma.community.findMany({
      where: { reviewStatus: GameReviewStatus.APPROVED },
      orderBy: { name: 'asc' },
      select: {
        ...COMMUNITY_SELECT,
        members: {
          where: { OR: [ACTIVE_MEMBER_WHERE, { status: CommunityMemberStatus.PENDING }] },
          select: { status: true, isAdmin: true },
        },
      },
    });
    return communities.map(({ members, ...community }) => {
      const pendingCount = members.filter((m) => m.status === CommunityMemberStatus.PENDING).length;
      return {
        ...community,
        pendingCount,
        memberCount: members.length - pendingCount,
        adminCount: members.filter((m) => m.isAdmin).length,
      };
    });
  }

  async list(query: CommunityQueryDto) {
    const { page = 1, limit = 12, search } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.CommunityWhereInput = {
      ...PUBLIC_COMMUNITY_WHERE,
      ...(search && {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const [items, total] = await Promise.all([
      this.prisma.community.findMany({
        where,
        select: PUBLIC_SELECT,
        orderBy: { name: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.community.count({ where }),
    ]);

    return {
      items: items.map(withMemberCount),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPrevPage: page > 1,
    };
  }

  async findBySlug(slug: string) {
    const item = await this.prisma.community.findUnique({
      where: { slug, ...PUBLIC_COMMUNITY_WHERE },
      select: { ...PUBLIC_SELECT, members: { where: ACTIVE_ADMIN_WHERE, select: { id: true }, take: 1 } },
    });
    if (!item) throw new NotFoundException(`Community "${slug}" not found`);
    const { members, ...community } = item;
    return { ...withMemberCount(community), acceptsRequests: members.length > 0 };
  }

  async create(dto: CreateCommunityDto) {
    const slug = dto.slug?.trim() || generateSlug(dto.name);
    const existing = await this.prisma.community.findUnique({ where: { slug } });
    if (existing) throw new ConflictException(`Slug "${slug}" already exists`);

    return this.prisma.community.create({
      data: {
        name: dto.name,
        slug,
        description: dto.description,
        coverImageUrl: dto.coverImageUrl,
        ...coverFocusCreateData(dto),
        isPublished: dto.isPublished ?? true,
      },
      select: COMMUNITY_SELECT,
    });
  }

  async update(id: string, dto: UpdateCommunityDto) {
    const item = await this.prisma.community.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Community not found');

    if (dto.slug && dto.slug !== item.slug) {
      const clash = await this.prisma.community.findUnique({ where: { slug: dto.slug } });
      if (clash) throw new ConflictException(`Slug "${dto.slug}" already exists`);
    }

    return this.prisma.community.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.slug !== undefined && { slug: dto.slug }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.coverImageUrl !== undefined && { coverImageUrl: dto.coverImageUrl || null }),
        ...coverFocusUpdateData(dto, {
          imageCleared: isClearedImageUrl(dto.coverImageUrl),
          imageReplaced:
            dto.coverImageUrl !== undefined &&
            !isClearedImageUrl(dto.coverImageUrl) &&
            dto.coverImageUrl !== item.coverImageUrl,
        }),
        ...(dto.isPublished !== undefined && { isPublished: dto.isPublished }),
      },
      select: COMMUNITY_SELECT,
    });
  }

  /** Ігри та статті спільноти лишаються на сайті, зникає лише тег. */
  async remove(id: string, actor: UserPublic) {
    await this.prisma.$transaction(async (tx) => {
      const community = await this.members.lockCommunity(tx, id, true);
      await tx.community.delete({ where: { id } });
      await this.actions.record(tx, {
        type: AdminActionType.COMMUNITY_DELETED,
        actorId: actor.id,
        target: { type: 'COMMUNITY', id, title: community.name },
      });
    });
  }

  // ── Керування: адмін спільноти або адмін сайту ─────────────────────────────

  async findForManage(id: string, user: UserPublic) {
    const item = await this.prisma.community.findUnique({
      where: { id },
      select: { ...PUBLIC_SELECT, reviewStatus: true },
    });
    if (!item) throw new NotFoundException('Спільноту не знайдено');
    await this.members.assertManages(this.prisma, item, user);
    const { reviewStatus: _reviewStatus, ...community } = withMemberCount(item);
    const pendingCount = await this.prisma.communityMember.count({
      where: { communityId: id, status: CommunityMemberStatus.PENDING },
    });
    return { ...community, pendingCount };
  }

  async updatePage(id: string, dto: CommunityPageDto, user: UserPublic) {
    return this.prisma.$transaction(async (tx) => {
      const community = await this.members.lockCommunity(tx, id, true);
      await this.members.assertManages(tx, community, user);
      return tx.community.update({
        where: { id },
        data: {
          description: dto.description,
          ...(dto.coverImageUrl === '' && { coverImageUrl: null }),
          ...coverFocusUpdateData(dto, { imageCleared: dto.coverImageUrl === '' }),
        },
        select: COMMUNITY_SELECT,
      });
    });
  }

  /** Обкладинка схваленої спільноти або власної заявки на нову. */
  async uploadCover(id: string, file: MultipartFile, user: UserPublic) {
    const assertMayEdit = async (db: Prisma.TransactionClient) => {
      const community = await db.community.findUnique({ where: { id } });
      if (!community) throw new NotFoundException('Спільноту не знайдено');
      if (community.reviewStatus === GameReviewStatus.APPROVED) await this.members.assertManages(db, community, user);
      else this.proposals.assertOwnOpen(community, user);
    };
    // Перевіряємо до збереження файлу і ще раз під блокуванням.
    await assertMayEdit(this.prisma);
    const saved = await this.uploads.saveImage(file);
    return this.prisma.$transaction(async (tx) => {
      await this.members.lockCommunity(tx, id, true);
      await assertMayEdit(tx);
      const community = await tx.community.update({
        where: { id },
        data: { coverImageUrl: saved.url, ...COVER_FOCUS_DEFAULTS },
        select: COMMUNITY_SELECT,
      });
      return { ...community, upload: saved };
    });
  }

  /** Знімає тег спільноти з гри або статті. Сам матеріал не змінюється. */
  async untag(id: string, kind: 'game' | 'article', itemId: string, user: UserPublic, reason?: string) {
    await this.prisma.$transaction(async (tx) => {
      const community = await this.members.lockCommunity(tx, id);
      await this.members.assertManages(tx, community, user);
      const where = { id: itemId, communityId: id };
      const data = { communityId: null };
      const [item] =
        kind === 'game'
          ? (await tx.game.updateManyAndReturn({ where, data, select: { title: true, masterId: true } })).map((g) => ({
              title: g.title,
              ownerId: g.masterId as string | null,
            }))
          : (await tx.contentItem.updateManyAndReturn({ where, data, select: { title: true, authorId: true } })).map(
              (a) => ({ title: a.title, ownerId: a.authorId }),
            );
      if (!item) throw new ConflictException('Цей матеріал уже без тега спільноти. Оновіть сторінку.');
      await this.events.record(tx, {
        type: CommunityEventType.COMMUNITY_UNTAGGED,
        communityId: id,
        actorId: user.id,
        userId: item.ownerId,
        note: reason,
        itemTitle: item.title,
      });
    });
  }
}

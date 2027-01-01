import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ContentStatus, ContentType, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { COMMUNITY_TAG_SELECT, resolveCommunityTag, toCommunityTag } from '../communities/community-tag';
import { PUBLIC_COMMUNITY_WHERE } from '../communities/community-visibility';
import type { UserPublic } from '../auth/types/auth-response.type';
import type { CreateContentDto } from './dto/create-content.dto';
import type { UpdateContentDto } from './dto/update-content.dto';
import type { ContentQueryDto } from './dto/content-query.dto';
import type { AdminContentQueryDto } from './dto/admin-content-query.dto';
import { generateSlug } from './utils/slug.util';
import {
  COVER_FOCUS_SELECT,
  coverFocusCreateData,
  coverFocusUpdateData,
  isClearedImageUrl,
} from '../../common/dto/cover-focus.dto';

// ─── Selects ──────────────────────────────────────────────────────────────────

const CONTENT_SELECT = {
  id: true,
  slug: true,
  type: true,
  status: true,
  title: true,
  excerpt: true,
  coverImageUrl: true,
  ...COVER_FOCUS_SELECT,
  isFeatured: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  author: { select: { id: true, displayName: true, avatarUrl: true } },
  category: { select: { id: true, name: true, slug: true } },
  tags: { select: { tag: { select: { id: true, name: true, slug: true } } } },
  community: COMMUNITY_TAG_SELECT,
} as const;

const CONTENT_WITH_BODY = { ...CONTENT_SELECT, content: true } as const;

type CommunityRow = Prisma.ContentItemGetPayload<{ select: { community: typeof COMMUNITY_TAG_SELECT } }>;

/** Публічний вигляд: тег прихованої спільноти не показуємо. */
const toPublic = <T extends CommunityRow>(item: T) => ({ ...item, community: toCommunityTag(item.community) });

// ─── Service ──────────────────────────────────────────────────────────────────

@Injectable()
export class ContentService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Public reads ───────────────────────────────────────────────────────────

  async list(query: ContentQueryDto) {
    const { type, page = 1, limit = 12, category, tag, community, search } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.ContentItemWhereInput = {
      status: ContentStatus.PUBLISHED,
      ...(type && { type }),
      ...(category && { category: { slug: category } }),
      ...(community && { community: { slug: community, ...PUBLIC_COMMUNITY_WHERE } }),
      ...(tag && { tags: { some: { tag: { slug: tag } } } }),
      ...(search && {
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { excerpt: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const [items, total] = await Promise.all([
      this.prisma.contentItem.findMany({
        where,
        select: CONTENT_SELECT,
        orderBy: [{ isFeatured: 'desc' }, { publishedAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.contentItem.count({ where }),
    ]);

    return { items: items.map(toPublic), total, page, limit, totalPages: Math.ceil(total / limit), hasNextPage: page * limit < total, hasPrevPage: page > 1 };
  }

  async findBySlug(slug: string) {
    const item = await this.prisma.contentItem.findUnique({
      where: { slug, status: ContentStatus.PUBLISHED },
      select: CONTENT_WITH_BODY,
    });
    if (!item) throw new NotFoundException(`Content "${slug}" not found`);
    return toPublic(item);
  }

  async featured(limit = 6) {
    const items = await this.prisma.contentItem.findMany({
      where: { status: ContentStatus.PUBLISHED, isFeatured: true },
      select: CONTENT_SELECT,
      orderBy: { publishedAt: 'desc' },
      take: limit,
    });
    return items.map(toPublic);
  }

  // ── Admin reads ─────────────────────────────────────────────────────────────

  async adminList(query: AdminContentQueryDto, own: Prisma.ContentItemWhereInput = {}) {
    const { type, status, page = 1, limit = 20, search } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.ContentItemWhereInput = {
      ...(type && { type }),
      ...own,
      ...(status && { status }),
      ...(search && {
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { slug: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const [items, total] = await Promise.all([
      this.prisma.contentItem.findMany({
        where,
        select: CONTENT_SELECT,
        orderBy: { updatedAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.contentItem.count({ where }),
    ]);

    return { items, total, page, limit, totalPages: Math.ceil(total / limit), hasNextPage: page * limit < total, hasPrevPage: page > 1 };
  }

  async findByIdAdmin(id: string) {
    const item = await this.prisma.contentItem.findUnique({
      where: { id },
      select: CONTENT_WITH_BODY,
    });
    if (!item) throw new NotFoundException(`Content "${id}" not found`);
    return item;
  }

  // ── Blog authors ────────────────────────────────────────────────────────────

  myArticles(query: AdminContentQueryDto, user: UserPublic) {
    return this.adminList(query, { authorId: user.id, type: ContentType.ARTICLE });
  }

  async myArticle(id: string, user: UserPublic) {
    const item = await this.prisma.contentItem.findFirst({
      where: { id, authorId: user.id, type: ContentType.ARTICLE },
      select: CONTENT_WITH_BODY,
    });
    if (!item) throw new NotFoundException('Статтю не знайдено');
    return item;
  }

  /**
   * Автор без ролі редактора працює лише з власними статтями. Тип і місце на головній вирішує редакція,
   * тому незмінені значення пропускаємо (форма надсилає їх завжди), а змінені відхиляємо.
   */
  private assertMayWrite(
    user: UserPublic,
    dto: UpdateContentDto,
    existing: { authorId: string | null; type: ContentType; isFeatured: boolean },
  ): void {
    if (user.role === UserRole.ADMIN || user.role === UserRole.EDITOR) return;
    if (existing.authorId !== user.id) throw new ForbiddenException('Змінювати можна лише власні статті');
    if (existing.type !== ContentType.ARTICLE || (dto.type ?? existing.type) !== ContentType.ARTICLE) {
      throw new ForbiddenException('Автор може писати лише статті');
    }
    if ((dto.isFeatured ?? existing.isFeatured) !== existing.isFeatured) {
      throw new ForbiddenException('Матеріали на головній обирає редакція');
    }
  }

  /** Тег буває лише в статей: якщо матеріал перестав бути статтею, тег знімається. */
  private communityTag(
    dto: UpdateContentDto,
    type: ContentType,
    existing: { communityId: string | null; authorId: string | null },
    user: UserPublic,
  ) {
    return resolveCommunityTag(this.prisma, {
      next: type === ContentType.ARTICLE ? dto.communityId : '',
      current: existing.communityId,
      ownerId: existing.authorId,
      userId: user.id,
    });
  }

  // ── CMS mutations ───────────────────────────────────────────────────────────

  async create(dto: CreateContentDto, user: UserPublic) {
    this.assertMayWrite(user, dto, { authorId: user.id, type: dto.type, isFeatured: false });
    const slug = dto.slug?.trim() || generateSlug(dto.title);

    // Check slug uniqueness
    const existing = await this.prisma.contentItem.findUnique({ where: { slug } });
    if (existing) {
      throw new ConflictException(`Slug "${slug}" is already taken`);
    }

    const status = dto.status ?? ContentStatus.DRAFT;
    const publishedAt =
      status === ContentStatus.PUBLISHED ? new Date() : undefined;

    return this.prisma.contentItem.create({
      data: {
        title: dto.title,
        slug,
        type: dto.type,
        status,
        content: dto.content,
        excerpt: dto.excerpt,
        coverImageUrl: dto.coverImageUrl,
        ...coverFocusCreateData(dto),
        isFeatured: dto.isFeatured ?? false,
        publishedAt,
        authorId: user.id,
        categoryId: dto.categoryId,
        communityId: await this.communityTag(dto, dto.type, { communityId: null, authorId: user.id }, user),
      },
      select: CONTENT_WITH_BODY,
    });
  }

  async update(id: string, dto: UpdateContentDto, user: UserPublic) {
    const existing = await this.prisma.contentItem.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Content "${id}" not found`);
    this.assertMayWrite(user, dto, existing);

    // Slug change: check uniqueness
    if (dto.slug && dto.slug !== existing.slug) {
      const conflict = await this.prisma.contentItem.findUnique({
        where: { slug: dto.slug },
      });
      if (conflict) throw new ConflictException(`Slug "${dto.slug}" is already taken`);
    }

    // Auto-set publishedAt when transitioning to PUBLISHED
    let publishedAt: Date | undefined = undefined;
    if (
      dto.status === ContentStatus.PUBLISHED &&
      existing.status !== ContentStatus.PUBLISHED &&
      !existing.publishedAt
    ) {
      publishedAt = new Date();
    }

    return this.prisma.contentItem.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.slug !== undefined && { slug: dto.slug }),
        ...(dto.type !== undefined && { type: dto.type }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.content !== undefined && { content: dto.content }),
        ...(dto.excerpt !== undefined && { excerpt: dto.excerpt }),
        ...(dto.coverImageUrl !== undefined && { coverImageUrl: dto.coverImageUrl || null }),
        ...coverFocusUpdateData(dto, {
          imageCleared: isClearedImageUrl(dto.coverImageUrl),
          imageReplaced:
            dto.coverImageUrl !== undefined &&
            !isClearedImageUrl(dto.coverImageUrl) &&
            dto.coverImageUrl !== existing.coverImageUrl,
        }),
        ...(dto.isFeatured !== undefined && { isFeatured: dto.isFeatured }),
        ...(dto.categoryId !== undefined && { categoryId: dto.categoryId }),
        communityId: await this.communityTag(dto, dto.type ?? existing.type, existing, user),
        ...(publishedAt && { publishedAt }),
      },
      select: CONTENT_WITH_BODY,
    });
  }

  async remove(id: string, user: UserPublic) {
    const existing = await this.prisma.contentItem.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Content "${id}" not found`);
    this.assertMayWrite(user, {}, existing);
    await this.prisma.contentItem.delete({ where: { id } });
  }
}

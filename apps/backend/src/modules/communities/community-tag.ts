import { ForbiddenException } from '@nestjs/common';
import { CommunityMemberStatus, type Prisma } from '@prisma/client';
import { isPublicCommunity, PUBLIC_COMMUNITY_WHERE } from './community-visibility';

export const COMMUNITY_TAG_SELECT = {
  select: { id: true, slug: true, name: true, isPublished: true, reviewStatus: true },
} as const;

type TagRow = Prisma.CommunityGetPayload<typeof COMMUNITY_TAG_SELECT> | null;

/** Тег для публічної сторінки: прихована спільнота його не показує. */
export function toCommunityTag(community: TagRow) {
  if (!community || !isPublicCommunity(community)) return null;
  const { id, slug, name } = community;
  return { id, slug, name };
}

/**
 * Нове значення тега гри або статті; undefined — не змінювати. Незмінене значення пропускаємо завжди
 * (форма надсилає його щоразу, а людина могла вже вийти зі спільноти), зняти тег може кожен, хто редагує,
 * а поставити інший — лише власник матеріалу, який зараз у цій спільноті.
 */
export async function resolveCommunityTag(
  tx: Prisma.TransactionClient,
  input: { next: string | undefined; current: string | null; ownerId: string | null; userId: string },
): Promise<string | null | undefined> {
  if (input.next === undefined) return undefined;
  const next = input.next || null;
  if (next === input.current) return undefined;
  if (!next) return null;
  if (input.ownerId !== input.userId) throw new ForbiddenException('Спільноту обирає лише автор');

  const membership = await tx.communityMember.findFirst({
    where: {
      communityId: next,
      userId: input.userId,
      status: CommunityMemberStatus.MEMBER,
      community: PUBLIC_COMMUNITY_WHERE,
    },
    select: { id: true },
  });
  if (!membership) throw new ForbiddenException('Обрати можна лише спільноту, у якій ви учасник');
  return next;
}

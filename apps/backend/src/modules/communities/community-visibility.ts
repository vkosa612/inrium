import {
  CommunityMemberStatus,
  GameReviewStatus,
  UserStatus,
  type Community,
  type Prisma,
} from '@prisma/client';

/** Єдина умова «спільноту видно на сайті»: її мають використовувати всі публічні запити. */
export const PUBLIC_COMMUNITY_WHERE = {
  isPublished: true,
  reviewStatus: GameReviewStatus.APPROVED,
} satisfies Prisma.CommunityWhereInput;

/** Та сама умова для вже прочитаної спільноти. */
export function isPublicCommunity(community: Pick<Community, 'isPublished' | 'reviewStatus'>): boolean {
  return community.isPublished && community.reviewStatus === GameReviewStatus.APPROVED;
}

/** Учасник, якого рахуємо: заблоковані випадають з лічильника, але після розблокування повертаються. */
export const ACTIVE_MEMBER_WHERE = {
  status: CommunityMemberStatus.MEMBER,
  user: { status: UserStatus.ACTIVE },
} satisfies Prisma.CommunityMemberWhereInput;

export const ACTIVE_ADMIN_WHERE = { ...ACTIVE_MEMBER_WHERE, isAdmin: true } satisfies Prisma.CommunityMemberWhereInput;

/** Заявки на нові спільноти, які чекають рішення адміна сайту. */
export const PROPOSAL_QUEUE_WHERE = {
  reviewStatus: GameReviewStatus.PENDING,
  proposedBy: { status: UserStatus.ACTIVE },
} satisfies Prisma.CommunityWhereInput;

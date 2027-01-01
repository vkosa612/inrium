import { CommunityEventType, GameEventType, GameReviewStatus, type Community, type Game } from '@prisma/client';
import { isPublicCommunity } from '../communities/community-visibility';
import { isPublicGame } from '../games/game-visibility';

/** Куди веде сповіщення. Прихована гра не має публічної сторінки, тому гравця ведемо до його заявок. */
export function notificationPath(
  type: GameEventType,
  game: Pick<Game, 'id' | 'slug' | 'status' | 'reviewStatus' | 'removedAt'>,
  isMaster: boolean,
): string {
  const leadsToPage = type === GameEventType.GAME_RESCHEDULED || type === GameEventType.GAME_APPROVED;
  if (leadsToPage && isPublicGame(game)) return `/games/${game.slug}`;
  if (type === GameEventType.GAME_RETURNED) return `/my/games/${game.id}/edit`;
  if (type === GameEventType.GAME_REMOVED) return '/my/games';
  if (leadsToPage || type === GameEventType.GAME_CANCELLED) {
    return isMaster ? '/my/games' : '/my/applications';
  }
  return isMaster ? `/my/games/${game.id}/applications` : '/my/applications';
}

/** Прихована спільнота не має публічної сторінки, тому ведемо до розділу «Мої спільноти». */
export function communityNotificationPath(
  type: CommunityEventType,
  community: Pick<Community, 'id' | 'slug' | 'isPublished' | 'reviewStatus'>,
): string {
  if (type === CommunityEventType.JOIN_REQUESTED || type === CommunityEventType.COMMUNITY_ADMIN_GRANTED) {
    return `/my/communities/${community.id}`;
  }
  // Повернуту заявку людина виправляє, доки її не схвалили.
  if (type === CommunityEventType.COMMUNITY_RETURNED && community.reviewStatus !== GameReviewStatus.APPROVED) {
    return `/my/communities/proposals/${community.id}`;
  }
  return isPublicCommunity(community) ? `/communities/${community.slug}` : '/my/communities';
}

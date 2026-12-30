import { GameEventType, type Game } from '@prisma/client';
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

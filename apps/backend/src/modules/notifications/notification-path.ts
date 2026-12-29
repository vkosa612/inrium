import { GameEventType, GameStatus } from '@prisma/client';

const WITHOUT_PUBLIC_PAGE: GameStatus[] = [GameStatus.DRAFT, GameStatus.CANCELLED];

/** Куди веде сповіщення. Прихована гра не має публічної сторінки, тому гравця ведемо до його заявок. */
export function notificationPath(
  type: GameEventType,
  game: { id: string; slug: string; status: GameStatus },
  isMaster: boolean,
): string {
  if (type === GameEventType.GAME_RESCHEDULED && !WITHOUT_PUBLIC_PAGE.includes(game.status)) {
    return `/games/${game.slug}`;
  }
  if (type === GameEventType.GAME_RESCHEDULED || type === GameEventType.GAME_CANCELLED) {
    return isMaster ? '/my/games' : '/my/applications';
  }
  return isMaster ? `/my/games/${game.id}/applications` : '/my/applications';
}

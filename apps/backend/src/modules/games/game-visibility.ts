import { GameReviewStatus, GameStatus, type Game, type Prisma } from '@prisma/client';

export const PUBLIC_GAME_STATUSES: GameStatus[] = [
  GameStatus.OPEN,
  GameStatus.FULL,
  GameStatus.IN_PROGRESS,
  GameStatus.FINISHED,
];

/** Єдина умова «гру видно на сайті»: її мають використовувати всі публічні запити до ігор. */
export const PUBLIC_GAME_WHERE = {
  status: { in: PUBLIC_GAME_STATUSES },
  reviewStatus: GameReviewStatus.APPROVED,
  removedAt: null,
} satisfies Prisma.GameWhereInput;

/** Та сама умова для вже прочитаної гри. */
export function isPublicGame(game: Pick<Game, 'status' | 'reviewStatus' | 'removedAt'>): boolean {
  return (
    PUBLIC_GAME_STATUSES.includes(game.status) &&
    game.reviewStatus === GameReviewStatus.APPROVED &&
    !game.removedAt
  );
}

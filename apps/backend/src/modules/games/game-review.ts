import { GameApplicationStatus, GameStatus, type Prisma } from '@prisma/client';
import { PUBLIC_GAME_WHERE } from './game-visibility';

/** Скільки ігор майстер має провести, щоб публікувати без перевірки модератором. */
export const GAMES_BEFORE_TRUST = 3;

/**
 * Проведена гра: була на сайті, її дата минула (а без дати майстер її завершив) і грав хоча б один схвалений гравець.
 * Самого статусу «Завершена» мало: його ставить майстер.
 */
export function conductedGameWhere(masterId: string): Prisma.GameWhereInput {
  return {
    ...PUBLIC_GAME_WHERE,
    masterId,
    applications: { some: { status: GameApplicationStatus.APPROVED } },
    OR: [{ startsAt: { lt: new Date() } }, { startsAt: null, status: GameStatus.FINISHED }],
  };
}

export function countConducted(tx: Pick<Prisma.TransactionClient, 'game'>, masterId: string): Promise<number> {
  return tx.game.count({ where: conductedGameWhere(masterId) });
}

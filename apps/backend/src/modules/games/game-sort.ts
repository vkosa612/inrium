import { GameStatus, Prisma } from '@prisma/client';

export const PUBLIC_GAME_STATUSES: GameStatus[] = [
  GameStatus.OPEN,
  GameStatus.FULL,
  GameStatus.IN_PROGRESS,
  GameStatus.FINISHED,
];

/** Майбутні та без дати вище за минулі; завершені — в кінці. Стабільний tie-break за id. */
export const PUBLIC_GAME_ORDER_SQL = Prisma.sql`
  CASE
    WHEN g.status = 'FINISHED' THEN 2
    WHEN g."startsAt" IS NOT NULL AND g."startsAt" < (NOW() AT TIME ZONE 'UTC') THEN 1
    ELSE 0
  END ASC,
  g."startsAt" ASC NULLS LAST,
  g."createdAt" DESC,
  g.id ASC
`;

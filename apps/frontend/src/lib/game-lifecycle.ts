import type { GameStatus } from '@/lib/api';

export const GAME_STATUS_TRANSITIONS: Record<GameStatus, GameStatus[]> = {
  DRAFT: ['OPEN', 'CANCELLED'],
  OPEN: ['DRAFT', 'FULL', 'IN_PROGRESS', 'CANCELLED'],
  FULL: ['OPEN', 'IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['FINISHED', 'CANCELLED'],
  FINISHED: [],
  CANCELLED: [],
};

export function allowedStatusOptions(current: GameStatus, fromApi?: string[]): GameStatus[] {
  const allowed = (fromApi?.length ? fromApi : GAME_STATUS_TRANSITIONS[current]) as GameStatus[];
  return [current, ...allowed.filter((status) => status !== current)];
}

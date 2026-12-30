import { GameStatus } from '@prisma/client';

export const OCCUPANCY_FILTERS = ['all', 'available', 'almost_full', 'closed'] as const;
export type OccupancyFilter = (typeof OCCUPANCY_FILTERS)[number];

export interface GameOccupancy {
  capacity: number | null;
  occupied: number;
  available: number | null;
  canApply: boolean;
}

/** Заповненість лише за схваленими учасниками. PENDING/REJECTED місця не займають. */
export function computeOccupancy(
  status: GameStatus | string,
  maxPlayers: number | null | undefined,
  approvedCount: number,
  startsAt?: Date | string | null,
  now = new Date(),
): GameOccupancy {
  const occupied = Math.max(0, approvedCount);
  const capacity = maxPlayers == null ? null : maxPlayers;
  const available = capacity == null ? null : Math.max(0, capacity - occupied);
  const started = startsAt != null && new Date(startsAt).getTime() <= now.getTime();
  const canApply =
    status === GameStatus.OPEN && (capacity == null || occupied < capacity) && !started;
  return { capacity, occupied, available, canApply };
}

export function matchesOccupancyFilter(
  occupancy: OccupancyFilter | undefined,
  computed: GameOccupancy,
  status: GameStatus | string,
): boolean {
  if (!occupancy || occupancy === 'all') return true;
  if (occupancy === 'available') return computed.canApply;
  if (occupancy === 'almost_full') {
    return (
      status === GameStatus.OPEN &&
      computed.available != null &&
      computed.available >= 1 &&
      computed.available <= 2
    );
  }
  return !computed.canApply;
}

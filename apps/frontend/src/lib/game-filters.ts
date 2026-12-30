import type { OccupancyFilter } from '@/lib/game-display';

export interface GameFilterValues {
  search?: string;
  gameSystemId?: string;
  occupancy?: OccupancyFilter | string;
  isPaid?: string;
  beginnerFriendly?: string;
  page?: string;
}

export const GAME_FILTER_KEYS = ['search', 'gameSystemId', 'occupancy', 'isPaid', 'beginnerFriendly'] as const;

export function readGameFilters(input: Record<string, string | string[] | undefined> | URLSearchParams): GameFilterValues {
  const get = (key: string) => {
    if (input instanceof URLSearchParams) return input.get(key) ?? undefined;
    const value = input[key];
    return Array.isArray(value) ? value[0] : value;
  };
  return {
    search: get('search') || undefined,
    gameSystemId: get('gameSystemId') || undefined,
    occupancy: get('occupancy') || undefined,
    isPaid: get('isPaid') || undefined,
    beginnerFriendly: get('beginnerFriendly') || undefined,
    page: get('page') || undefined,
  };
}

export function gameFiltersToQuery(filters: GameFilterValues, extra: Record<string, string | number | undefined> = {}): Record<string, string | number | undefined> {
  return {
    search: filters.search,
    gameSystemId: filters.gameSystemId,
    occupancy: filters.occupancy && filters.occupancy !== 'all' ? filters.occupancy : undefined,
    isPaid: filters.isPaid,
    beginnerFriendly: filters.beginnerFriendly,
    ...extra,
  };
}

export function gameFiltersToSearchParams(filters: GameFilterValues, options: { includePage?: boolean } = {}): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of GAME_FILTER_KEYS) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  if (options.includePage && filters.page && filters.page !== '1') params.set('page', filters.page);
  return params;
}

export function gamesCatalogHref(filters: GameFilterValues): string {
  const qs = gameFiltersToSearchParams(filters).toString();
  return qs ? `/games?${qs}` : '/games';
}

export function hasActiveGameFilters(filters: GameFilterValues): boolean {
  return GAME_FILTER_KEYS.some((key) => Boolean(filters[key]));
}

import type { GameListItem } from '@/lib/api';

export type GamePriceUnit = 'SESSION' | 'CAMPAIGN' | 'PLAYER_SESSION';
export type OccupancyFilter = 'all' | 'available' | 'almost_full' | 'closed';

export const GAME_CURRENCIES = ['UAH', 'USD', 'EUR'] as const;
export const GAME_PRICE_UNITS: Array<{ value: GamePriceUnit; label: string }> = [
  { value: 'SESSION', label: 'За сесію' },
  { value: 'CAMPAIGN', label: 'За кампанію' },
  { value: 'PLAYER_SESSION', label: 'За гравця за сесію' },
];

const CURRENCY_LABEL: Record<string, string> = { UAH: 'грн', USD: 'USD', EUR: 'EUR' };
const UNIT_LABEL: Record<GamePriceUnit, string> = {
  SESSION: 'за сесію',
  CAMPAIGN: 'за кампанію',
  PLAYER_SESSION: 'за гравця за сесію',
};

export function occupancyOf(game: Pick<GameListItem, 'status' | 'maxPlayers' | 'approvedCount' | 'capacity' | 'occupied' | 'available' | 'canApply'>) {
  const occupied = game.occupied ?? game.approvedCount ?? 0;
  const capacity = game.capacity !== undefined ? game.capacity : game.maxPlayers;
  const available =
    game.available !== undefined
      ? game.available
      : capacity == null
        ? null
        : Math.max(0, capacity - occupied);
  const canApply = game.canApply ?? (game.status === 'OPEN' && (capacity == null || occupied < capacity));
  return { capacity, occupied, available, canApply };
}

export function recruitmentClosed(game: Pick<GameListItem, 'status' | 'maxPlayers' | 'approvedCount' | 'canApply'>): boolean {
  return !occupancyOf(game).canApply;
}

export function formatOccupancy(game: Pick<GameListItem, 'status' | 'maxPlayers' | 'approvedCount' | 'capacity' | 'occupied' | 'available'>): string {
  const { capacity, occupied } = occupancyOf(game);
  if (capacity == null) return `Гравців: ${occupied}`;
  return `${occupied}/${capacity}`;
}

export function formatAvailableSeats(game: Pick<GameListItem, 'status' | 'maxPlayers' | 'approvedCount' | 'capacity' | 'occupied' | 'available'>): string {
  const { available, capacity } = occupancyOf(game);
  if (capacity == null || available == null) return 'Без обмеження місць';
  if (available === 0) return 'Вільних місць немає';
  if (available === 1) return '1 вільне місце';
  if (available >= 2 && available <= 4) return `${available} вільні місця`;
  return `${available} вільних місць`;
}

export function formatGamePrice(game: Pick<GameListItem, 'isPaid' | 'priceMinor' | 'currency' | 'priceUnit'>): string {
  if (!game.isPaid) return 'Безкоштовно';
  if (game.priceMinor == null || !game.currency) return 'Платна гра';
  const major = game.priceMinor / 100;
  const amount = Number.isInteger(major) ? String(major) : major.toFixed(2);
  const currency = CURRENCY_LABEL[game.currency] ?? game.currency;
  const unit = game.priceUnit ? UNIT_LABEL[game.priceUnit] : '';
  return [amount, currency, unit].filter(Boolean).join(' ');
}

export function parseMajorToMinor(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  const match = normalized.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

export function minorToMajorInput(priceMinor: number | null | undefined): string {
  if (priceMinor == null) return '';
  const major = priceMinor / 100;
  return Number.isInteger(major) ? String(major) : major.toFixed(2);
}

export function recruitmentStatusLabelFor(game: Pick<GameListItem, 'status' | 'maxPlayers' | 'approvedCount' | 'canApply'>): string {
  if (game.status === 'OPEN' && recruitmentClosed(game)) return 'Закрита для заявок';
  const labels: Record<string, string> = {
    OPEN: 'Відкрита для заявок',
    FULL: 'Закрита для заявок',
    IN_PROGRESS: 'Гра триває',
    FINISHED: 'Завершена',
    CANCELLED: 'Скасована',
    DRAFT: 'Чернетка',
  };
  return labels[game.status] ?? game.status;
}

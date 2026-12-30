import { describe, expect, it } from 'vitest';
import {
  formatAvailableSeats,
  formatGamePrice,
  formatOccupancy,
  occupancyOf,
  parseMajorToMinor,
  recruitmentClosed,
} from '@/lib/game-display';
import { gamesCatalogHref, hasActiveGameFilters, readGameFilters } from '@/lib/game-filters';

const base = { status: 'OPEN', maxPlayers: 5, approvedCount: 3 };

describe('відображення параметрів гри', () => {
  it('рахує заповненість і вартість', () => {
    expect(formatOccupancy(base)).toBe('3/5');
    expect(formatAvailableSeats(base)).toBe('2 вільні місця');
    expect(formatGamePrice({ isPaid: false })).toBe('Безкоштовно');
    expect(formatGamePrice({ isPaid: true, priceMinor: 15000, currency: 'UAH', priceUnit: 'SESSION' })).toBe('150 грн за сесію');
    expect(parseMajorToMinor('19,50')).toBe(1950);
    expect(parseMajorToMinor('-1')).toBeNull();
  });

  it('FULL і FINISHED закривають набір, але не вигадують повний склад', () => {
    expect(recruitmentClosed({ status: 'FULL', maxPlayers: 5, approvedCount: 5 })).toBe(true);
    expect(occupancyOf({ status: 'FINISHED', maxPlayers: 5, approvedCount: 2 }).available).toBe(3);
    expect(recruitmentClosed({ status: 'FINISHED', maxPlayers: 5, approvedCount: 2 })).toBe(true);
  });

  it('зберігає фільтри в URL каталогу', () => {
    const filters = readGameFilters({ gameSystemId: 'sys', occupancy: 'available', isPaid: 'false', beginnerFriendly: 'true' });
    expect(hasActiveGameFilters(filters)).toBe(true);
    expect(gamesCatalogHref(filters)).toBe('/games?gameSystemId=sys&occupancy=available&isPaid=false&beginnerFriendly=true');
  });
});

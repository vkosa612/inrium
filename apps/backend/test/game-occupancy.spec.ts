import { GameStatus } from '@prisma/client';
import { computeOccupancy, matchesOccupancyFilter } from '../src/modules/games/game-occupancy';
import { normalizeGamePayment } from '../src/modules/games/game-payment';

describe('Заповненість гри', () => {
  it('рахує вільні місця лише за схваленими і не допускає відʼємних значень', () => {
    expect(computeOccupancy(GameStatus.OPEN, 5, 3)).toEqual({
      capacity: 5,
      occupied: 3,
      available: 2,
      canApply: true,
    });
    expect(computeOccupancy(GameStatus.OPEN, 2, 5).available).toBe(0);
  });

  it('майже заповнені — OPEN з 1–2 вільними місцями', () => {
    const almost = computeOccupancy(GameStatus.OPEN, 5, 3);
    expect(matchesOccupancyFilter('almost_full', almost, GameStatus.OPEN)).toBe(true);
    expect(matchesOccupancyFilter('almost_full', computeOccupancy(GameStatus.OPEN, 5, 2), GameStatus.OPEN)).toBe(false);
  });

  it('після початку гри нові заявки закриті, навіть якщо статус OPEN', () => {
    const started = computeOccupancy(GameStatus.OPEN, 5, 2, new Date(Date.now() - 60_000));
    expect(started.canApply).toBe(false);
    expect(computeOccupancy(GameStatus.OPEN, 5, 2, new Date(Date.now() + 60_000)).canApply).toBe(true);
  });

  it('FINISHED не вважається повним складом, але набір закрито', () => {
    const finished = computeOccupancy(GameStatus.FINISHED, 5, 2);
    expect(finished.available).toBe(3);
    expect(finished.canApply).toBe(false);
    expect(matchesOccupancyFilter('closed', finished, GameStatus.FINISHED)).toBe(true);
    expect(matchesOccupancyFilter('available', finished, GameStatus.FINISHED)).toBe(false);
  });
});

describe('Вартість гри', () => {
  it('безкоштовна гра очищає поля оплати', () => {
    expect(normalizeGamePayment({ isPaid: false, priceMinor: 15000, currency: 'UAH', priceUnit: 'SESSION' })).toEqual({
      isPaid: false,
      priceMinor: null,
      currency: null,
      priceUnit: null,
    });
  });

  it('платна гра вимагає вартість, валюту й одиницю', () => {
    expect(() => normalizeGamePayment({ isPaid: true })).toThrow('Для платної гри вкажіть вартість');
    expect(() => normalizeGamePayment({ isPaid: true, priceMinor: -1, currency: 'UAH', priceUnit: 'SESSION' })).toThrow();
    expect(() => normalizeGamePayment({ isPaid: true, priceMinor: 1000, currency: 'GBP', priceUnit: 'SESSION' })).toThrow();
  });
});

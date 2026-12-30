import { describe, expect, it } from 'vitest';
import { formatDateTime, toDatetimeLocalValue, zonedLocalToIso } from '@/lib/datetime';

describe('часові пояси', () => {
  it('UTC-момент відображається в Europe/Kyiv, а не як UTC', () => {
    expect(
      formatDateTime('2026-10-23T16:59:00.000Z', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Europe/Kyiv',
      }),
    ).toContain('19:59');
  });

  it('явний UTC не зсуває годину', () => {
    expect(
      formatDateTime('2026-10-23T16:59:00.000Z', {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: 'UTC',
      }),
    ).toMatch(/16:59/);
  });

  it('коректно проходить весняний перехід DST у Києві', () => {
    // 2026-03-29 01:00 UTC = 04:00 EEST після переходу (остання неділя березня).
    const local = toDatetimeLocalValue('2026-03-29T01:00:00.000Z', 'Europe/Kyiv');
    expect(local).toBe('2026-03-29T04:00');
    expect(zonedLocalToIso('2026-03-29T04:00', 'Europe/Kyiv')).toBe('2026-03-29T01:00:00.000Z');
  });

  it('коректно проходить осінній перехід DST у Києві', () => {
    // 2026-10-25 01:00 UTC = 03:00 EET після повернення на зимовий час.
    const local = toDatetimeLocalValue('2026-10-25T01:00:00.000Z', 'Europe/Kyiv');
    expect(local).toBe('2026-10-25T03:00');
    expect(zonedLocalToIso('2026-10-25T03:00', 'Europe/Kyiv')).toBe('2026-10-25T01:00:00.000Z');
  });
});

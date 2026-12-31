import { afterAll, describe, expect, it } from 'vitest';
import { formatKyivDate, formatKyivDateTime, formatVisitorTime, fromKyivInput, toKyivInput } from '@inrium/shared';

const originalTz = process.env.TZ;
afterAll(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe.each([
  ['UTC', 0],
  ['Europe/Warsaw', -60],
  ['America/New_York', 300],
])('машина в поясі %s', (tz, winterOffset) => {
  const inZone = (check: () => void) => () => {
    process.env.TZ = tz;
    expect(new Date('2027-01-15T12:00:00Z').getTimezoneOffset()).toBe(winterOffset);
    check();
  };

  it('показує київський час узимку, влітку й після опівночі', inZone(() => {
    expect(formatKyivDateTime('2027-01-15T17:00:00Z')).toBe('15 січня 2027 р. о 19:00 за Києвом');
    expect(formatKyivDateTime('2027-07-15T16:00:00Z')).toBe('15 липня 2027 р. о 19:00 за Києвом');
    expect(formatKyivDateTime('2027-01-15T22:30:00Z')).toBe('16 січня 2027 р. о 00:30 за Києвом');
    expect(formatKyivDateTime('2027-01-15T17:00:00Z', { weekday: true })).toMatch(/^п.ятниця, 15 січня 2027 р\. о 19:00 за Києвом$/);
    expect(formatKyivDate('2027-01-15T22:30:00Z')).toBe('16 січня 2027 р.');
    expect(formatKyivDate('2027-01-15T22:30:00Z', '2-digit')).toBe('16.01.2027');
  }));

  it('введене читається як київське й повертається у форму без змін', inZone(() => {
    expect(fromKyivInput('2027-01-15T19:00')).toBe('2027-01-15T17:00:00.000Z');
    expect(fromKyivInput('2027-07-15T19:00')).toBe('2027-07-15T16:00:00.000Z');
    expect(fromKyivInput('2027-01-01T00:15')).toBe('2026-12-31T22:15:00.000Z');
    for (const value of ['2027-01-15T19:00', '2027-07-15T00:00', '2027-03-28T02:59', '2027-03-28T04:00', '2027-10-31T03:30', '2027-10-31T04:00']) {
      expect(toKyivInput(fromKyivInput(value))).toBe(value);
    }
  }));

  it('ночі переведення годинника', inZone(() => {
    expect(fromKyivInput('2027-03-28T03:30')).toBe('2027-03-28T01:30:00.000Z'); // такого часу немає → 04:30
    expect(fromKyivInput('2027-10-31T03:30')).toBe('2027-10-31T00:30:00.000Z'); // двічі → перше
  }));

  it('підказка без явного поясу бере пояс машини', inZone(() => {
    const expected = { UTC: '17:00', 'Europe/Warsaw': '18:00', 'America/New_York': '12:00' }[tz];
    expect(formatVisitorTime('2027-01-15T17:00:00Z')).toBe(expected);
  }));
});

describe('підказка «У вас»', () => {
  it('прихована, коли годинник збігається з київським', () => {
    expect(formatVisitorTime('2027-01-15T17:00:00Z', 'Europe/Kiev')).toBeNull();
    expect(formatVisitorTime('2027-01-15T17:00:00Z', 'Europe/Bucharest')).toBeNull();
  });

  it('показує дату, якщо в людини інший день', () => {
    expect(formatVisitorTime('2027-01-15T22:30:00Z', 'Europe/Warsaw')).toBe('15 січня о 23:30');
    expect(formatVisitorTime('2027-01-15T17:00:00Z', 'Asia/Tokyo')).toBe('16 січня о 02:00');
  });
});

it('без дати', () => {
  expect(formatKyivDateTime(null)).toBe('Дата уточнюється');
  expect(formatKyivDate(null)).toBe('');
  expect(formatVisitorTime(null)).toBeNull();
  expect(toKyivInput(undefined)).toBe('');
  expect(fromKyivInput('')).toBeNull();
});

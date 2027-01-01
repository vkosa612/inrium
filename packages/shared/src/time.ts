/**
 * Єдиний час платформи. У БД лежить точний момент (UTC), люди бачать і вводять київський час.
 * Функції не залежать від поясу машини: сервер у Docker працює в UTC, браузер — у поясі відвідувача.
 *
 * Навмисно стара назва поясу: `Europe/Kyiv` з'явилася у 2022 р., і старі браузери на ній кидають RangeError.
 */
export const PLATFORM_TIME_ZONE = 'Europe/Kiev';

const LOCALE = 'uk-UA';
const DAY_MS = 24 * 60 * 60 * 1000;
const NO_DATE = 'Дата уточнюється';

type Instant = string | null | undefined;
type MonthStyle = 'long' | 'short' | '2-digit';

/** Показ годинника в поясі як число «ніби UTC»: зручно порівнювати й віднімати. Без поясу — пояс машини. */
function wallClock(instant: number, timeZone?: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
}

function formatTime(date: Date, timeZone?: string): string {
  return date.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone });
}

/** Лише дата за Києвом: «15 січня 2027 р.», «15 січ. 2027 р.» або «15.01.2027». */
export function formatKyivDate(value: Instant, month: MonthStyle = 'long'): string {
  if (!value) return '';
  return new Date(value).toLocaleDateString(LOCALE, {
    day: month === '2-digit' ? '2-digit' : 'numeric', month, year: 'numeric', timeZone: PLATFORM_TIME_ZONE,
  });
}

/** Дата й час за Києвом: «15 січня 2027 р. о 19:00 за Києвом». */
export function formatKyivDateTime(value: Instant, { weekday = false } = {}): string {
  if (!value) return NO_DATE;
  const date = new Date(value);
  const day = weekday
    ? `${date.toLocaleDateString(LOCALE, { weekday: 'long', timeZone: PLATFORM_TIME_ZONE })}, `
    : '';
  return `${day}${formatKyivDate(value)} о ${formatTime(date, PLATFORM_TIME_ZONE)} за Києвом`;
}

/**
 * Той самий момент за годинником відвідувача: «18:00», а якщо відрізняється й день — «16 січня о 02:00».
 * null, якщо годинник збігається з київським. Викликати лише в браузері: на сервері це пояс сервера.
 */
export function formatVisitorTime(value: Instant, timeZone?: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  const kyiv = wallClock(date.getTime(), PLATFORM_TIME_ZONE);
  const visitor = wallClock(date.getTime(), timeZone);
  if (kyiv === visitor) return null;
  const time = formatTime(date, timeZone);
  if (Math.floor(kyiv / DAY_MS) === Math.floor(visitor / DAY_MS)) return time;
  return `${date.toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', timeZone })} о ${time}`;
}

/** Момент → значення `<input type="datetime-local">` за Києвом. */
export function toKyivInput(value: Instant): string {
  if (!value) return '';
  return new Date(wallClock(new Date(value).getTime(), PLATFORM_TIME_ZONE)).toISOString().slice(0, 16);
}

/**
 * Значення `<input type="datetime-local">`, введене за Києвом, → момент в ISO (UTC); null для порожнього.
 * Час, пропущений навесні (03:30), зсувається вперед на годину; повторений восени — перше з двох проходжень.
 */
export function fromKyivInput(value: string): string | null {
  const wall = value ? Date.parse(`${value.slice(0, 16)}Z`) : NaN;
  if (Number.isNaN(wall)) return null;
  const offsetAt = (instant: number) => wallClock(instant, PLATFORM_TIME_ZONE) - instant;
  const [before, after] = [wall - offsetAt(wall - DAY_MS), wall - offsetAt(wall + DAY_MS)];
  const match = [before, after].find((instant) => wallClock(instant, PLATFORM_TIME_ZONE) === wall);
  return new Date(match ?? before).toISOString();
}

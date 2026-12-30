export const DEFAULT_DISPLAY_TIME_ZONE = 'Europe/Kyiv';

export function resolveTimeZone(timeZone?: string | null): string {
  const value = timeZone?.trim();
  if (!value) return DEFAULT_DISPLAY_TIME_ZONE;
  try {
    Intl.DateTimeFormat('uk-UA', { timeZone: value }).format(new Date());
    return value;
  } catch {
    return DEFAULT_DISPLAY_TIME_ZONE;
  }
}

export function formatDateTime(
  value: string | Date | null | undefined,
  options: Omit<Intl.DateTimeFormatOptions, 'timeZone'> & { timeZone?: string | null } = {},
): string {
  if (!value) return 'Дата уточнюється';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return 'Дата уточнюється';
  const { timeZone, ...format } = options;
  return date.toLocaleString('uk-UA', {
    timeZone: resolveTimeZone(timeZone),
    ...format,
  });
}

export function formatDateOnly(
  value: string | Date | null | undefined,
  options: Omit<Intl.DateTimeFormatOptions, 'timeZone'> & { timeZone?: string | null } = {},
): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const { timeZone, ...format } = options;
  return date.toLocaleDateString('uk-UA', {
    timeZone: resolveTimeZone(timeZone),
    ...format,
  });
}

/** datetime-local у зоні події, без підміни зоною браузера. */
export function toDatetimeLocalValue(iso: string | null | undefined, timeZone?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: resolveTimeZone(timeZone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? '0');
  const asUtc = Date.UTC(read('year'), read('month') - 1, read('day'), read('hour'), read('minute'), read('second'));
  return asUtc - instant.getTime();
}

/** Інтерпретує datetime-local як локальний час у заданій IANA-зоні й повертає UTC ISO. */
export function zonedLocalToIso(local: string, timeZone?: string | null): string | undefined {
  if (!local) return undefined;
  const zone = resolveTimeZone(timeZone);
  const match = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return undefined;
  const [, year, month, day, hour, minute] = match;
  const wallAsUtc = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
  let instant = wallAsUtc - zoneOffsetMs(new Date(wallAsUtc), zone);
  instant = wallAsUtc - zoneOffsetMs(new Date(instant), zone);
  return new Date(instant).toISOString();
}

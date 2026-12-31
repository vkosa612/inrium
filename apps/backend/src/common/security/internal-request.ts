import { createHash, timingSafeEqual } from 'crypto';
import type { IncomingHttpHeaders } from 'http';

/** Спільний секрет для запитів між Next.js і backend. Користувацькі запити його ніколи не містять. */
export const INTERNAL_KEY_HEADER = 'x-internal-key';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Чи надіслав запит сам сайт (серверний рендер Next.js). Порожній секрет = ніхто не «внутрішній». */
export function isInternalRequest(headers: IncomingHttpHeaders, secret: string | undefined): boolean {
  const provided = headers[INTERNAL_KEY_HEADER];
  if (!secret || typeof provided !== 'string') return false;
  return timingSafeEqual(digest(provided), digest(secret));
}

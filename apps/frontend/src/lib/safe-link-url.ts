const MAX_URL_LENGTH = 512;

/**
 * Внутрішній маршрут (`/games`) або http(s)-URL без облікових даних.
 * Дзеркало backend-валідатора safe-link-url.validator.ts (сервер — джерело істини).
 */
export function isSafeLinkUrl(value: string): boolean {
  if (value.length > MAX_URL_LENGTH) return false;
  if (/[\u0000-\u001f\u007f\s\\]/.test(value)) return false;
  if (value.startsWith('/')) return !value.startsWith('//');
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password;
  } catch {
    return false;
  }
}

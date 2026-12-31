import { INTERNAL_KEY_HEADER, internalApiSecret } from '@/lib/http';

/**
 * Сторінки збираються без доступу до API, тож у збірку потрапляють порожні заготовки.
 * Одразу після старту позначаємо їх застарілими, щоб перший відвідувач отримав справжні дані.
 */
export function register(): void {
  const secret = internalApiSecret();
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NODE_ENV !== 'production' || !secret) return;

  const url = `http://127.0.0.1:${process.env.PORT ?? 3000}/internal/revalidate`;
  let attempts = 0;
  const attempt = async () => {
    attempts += 1;
    const ok = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [INTERNAL_KEY_HEADER]: secret },
      body: JSON.stringify({ all: true }),
      cache: 'no-store',
    }).then((res) => res.ok, () => false);
    if (ok) return;
    if (attempts < 50) setTimeout(() => void attempt(), 200);
    else console.warn('[INRIUM] Не вдалося скинути сторінки зі збірки після старту');
  };
  setTimeout(() => void attempt(), 50);
}

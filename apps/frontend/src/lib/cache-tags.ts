/** Мітки кешу публічних даних. Той самий перелік — у backend: common/page-cache/page-cache.service.ts. */
export const CACHE_TAGS = [
  'content',
  'systems',
  'games',
  'communities',
  'users',
  'home',
  'appearance',
] as const;
export type CacheTag = (typeof CACHE_TAGS)[number];

/** `next build` іде без доступу до API: сторінки зі збірки оновлюються одразу після старту (instrumentation.ts). */
export const IS_BUILD = process.env.NEXT_PHASE === 'phase-production-build';

/** Страховий термін (сек), якщо сигнал про зміну не дійшов. Сторінки мають той самий `revalidate = 60`. */
export const PUBLIC_REVALIDATE_SECONDS = 60;

/**
 * Опції fetch для публічних даних: сервер кешує їх за мітками, браузер завжди питає свіжі.
 * `store: false` — для довільного тексту пошуку: кожен запит унікальний і лише забивав би кеш.
 */
export function publicData(tags: CacheTag[], { store = true } = {}): RequestInit {
  if (typeof window !== 'undefined' || !store) return { cache: 'no-store' };
  return { next: { revalidate: PUBLIC_REVALIDATE_SECONDS, tags } };
}

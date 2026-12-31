import { notFound } from 'next/navigation';
import { ApiRequestError } from './http';

/**
 * 404 показуємо лише тоді, коли API сам відповів «не знайдено». Решта помилок (ліміт, 5xx, мережа) —
 * тимчасовий збій: виняток іде далі, Next.js лишає попередню збережену сторінку або показує error.tsx.
 */
export async function orNotFound<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (err) {
    if (err instanceof ApiRequestError && err.status === 404) notFound();
    throw err;
  }
}

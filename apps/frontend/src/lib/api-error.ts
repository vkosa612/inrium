import { ApiRequestError } from '@/lib/http';

export function apiErrorStatus(error: unknown): number | null {
  return error instanceof ApiRequestError ? error.status : null;
}

export function isNotFoundError(error: unknown): boolean {
  return apiErrorStatus(error) === 404;
}

export function apiErrorMessage(error: unknown, fallback: string): string {
  const status = apiErrorStatus(error);
  if (status === 429) return 'Забагато запитів. Зачекайте хвилину і спробуйте ще раз.';
  if (status === 503) return 'Сервіс тимчасово недоступний. Спробуйте ще раз.';
  if (status && status >= 500) return 'Внутрішня помилка сервера. Спробуйте ще раз.';
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

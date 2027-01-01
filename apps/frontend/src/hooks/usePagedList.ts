'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Paged } from '@/lib/api';
import { formatApiError } from '@/lib/formatApiError';

type Query = { page: number; search?: string } & Record<string, string | number | undefined>;

/** Список зі сторінками та фільтрами. fetchList має бути сталою функцією, інакше запити зацикляться. */
export function usePagedList<T, Q extends Query>(
  fetchList: (query: Q) => Promise<Pick<Paged<T>, 'items' | 'total' | 'totalPages'>>,
  initial: Q,
) {
  const [query, setQuery] = useState(initial);
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<Pick<Paged<T>, 'items' | 'total' | 'totalPages'> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    // Відповідь на попередній запит могла запізнитися: її не показуємо.
    let active = true;
    setLoading(true);
    fetchList(query)
      .then((next) => {
        if (!active) return;
        // Остання справа на останній сторінці зникла: повертаємося на ту, що ще є.
        if (next.totalPages > 0 && query.page > next.totalPages) {
          setQuery({ ...query, page: next.totalPages });
          return;
        }
        setError('');
        setData(next);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(formatApiError(err));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchList, query, version]);

  return {
    items: data?.items ?? [],
    total: data?.total,
    totalPages: data?.totalPages ?? 0,
    query,
    loading,
    error,
    setError,
    setFilter: (patch: Partial<Q>) => setQuery((prev) => ({ ...prev, ...patch, page: 1 })),
    setPage: (page: number) => setQuery((prev) => ({ ...prev, page })),
    reload: useCallback(() => setVersion((v) => v + 1), []),
  };
}

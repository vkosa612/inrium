'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { apiGetModerationSummary, apiGetUnreadNotifications } from '@/lib/api';
import { canModerate } from '@/lib/navigation';

const POLL_MS = 60_000;

interface NotificationsContextValue {
  unread: number;
  setUnread: (count: number) => void;
  /** Справи, що чекають модератора; null, якщо людина не модератор або число ще невідоме. */
  moderation: { games: number; reports: number } | null;
  refreshModeration: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue>({
  unread: 0,
  setUnread: () => {},
  moderation: null,
  refreshModeration: async () => {},
});

/**
 * Лічильник непрочитаних. Стоїть вище за сторінки, щоб шапка не блимала при переході.
 * Запитує лише браузер: готові сторінки в спільному кеші особистих даних не містять.
 */
export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const pathname = usePathname();
  const [state, setState] = useState<{ userId: string; count: number } | null>(null);

  const moderatorId = user && canModerate(user) ? user.id : undefined;
  const [summary, setSummary] = useState<{ userId: string; games: number; reports: number } | null>(null);
  const refreshModeration = useCallback(async () => {
    if (!moderatorId) return;
    try {
      const { games, reports } = await apiGetModerationSummary();
      setSummary({ userId: moderatorId, games, reports });
    } catch {
      // Як і лічильник сповіщень, це лише підказка.
    }
  }, [moderatorId]);

  const setUnread = useCallback(
    (count: number) => {
      if (userId) setState({ userId, count });
    },
    [userId],
  );

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      void refreshModeration();
      try {
        const { count } = await apiGetUnreadNotifications();
        if (active) setUnread(count);
      } catch {
        // Лічильник допоміжний: лишаємо попереднє число до наступної спроби.
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    const onVisible = () => void refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId, pathname, setUnread, refreshModeration]);

  // Число прив'язане до користувача: після виходу чи зміни акаунта чужий лічильник не видно.
  const unread = state && state.userId === userId ? state.count : 0;
  const moderation = summary && summary.userId === moderatorId ? summary : null;
  const value = useMemo(
    () => ({ unread, setUnread, moderation, refreshModeration }),
    [unread, setUnread, moderation, refreshModeration],
  );
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications(): NotificationsContextValue {
  return useContext(NotificationsContext);
}

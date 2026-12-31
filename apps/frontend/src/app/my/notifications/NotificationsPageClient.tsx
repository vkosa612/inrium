'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { formatKyivDateTime } from '@inrium/shared';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import VisitorTime from '@/components/VisitorTime';
import { useNotifications } from '@/context/NotificationsContext';
import { apiGetNotifications, apiReadNotifications, type NotificationItem } from '@/lib/api';
import { formatApiError } from '@/lib/formatApiError';
import { notificationText } from '@/lib/notifications';

export default function NotificationsPageClient() {
  const { unread, setUnread } = useNotifications();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(
    async (next: number) => {
      setLoading(true);
      setError('');
      try {
        const result = await apiGetNotifications(next);
        // Нові сповіщення зсувають сторінки, тож той самий рядок може прийти двічі.
        setItems((prev) => {
          const shown = next === 1 ? [] : prev;
          const ids = new Set(shown.map((i) => i.id));
          return [...shown, ...result.items.filter((i) => !ids.has(i.id))];
        });
        setPage(next);
        setTotalPages(result.totalPages);

        // Показане вважаємо прочитаним; виділення лишається, поки людина на сторінці.
        const fresh = result.items.filter((i) => !i.readAt).map((i) => i.id);
        if (fresh.length) setUnread((await apiReadNotifications(fresh)).count);
      } catch (err) {
        setError(formatApiError(err, 'Не вдалося завантажити сповіщення'));
      } finally {
        setLoading(false);
      }
    },
    [setUnread],
  );

  useEffect(() => {
    void load(1);
  }, [load]);

  async function readAll() {
    setError('');
    try {
      setUnread((await apiReadNotifications()).count);
    } catch (err) {
      setError(formatApiError(err, 'Не вдалося позначити сповіщення'));
    }
  }

  return (
    <>
      <Header />
      <main style={{ maxWidth: 720, margin: '0 auto', padding: '32px 24px 80px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 24 }}>
          <h1 style={{ fontSize: 26, fontWeight: 800, margin: 0 }}>Сповіщення</h1>
          {unread > 0 && !loading && (
            <button type="button" onClick={() => void readAll()} className="btn btn--secondary">
              Позначити всі прочитаними
            </button>
          )}
        </div>

        {error && (
          <div role="alert" style={{ marginBottom: 16, padding: '10px 14px', border: '1px solid var(--danger)', borderRadius: 8, fontSize: 13, color: 'var(--danger)' }}>
            {error}
          </div>
        )}

        {items.length > 0 && (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.url}
                  style={{
                    display: 'block', padding: '16px 20px', background: 'var(--bg-card)', borderRadius: 12,
                    border: `1px solid ${item.readAt ? 'var(--border)' : 'var(--accent-text)'}`,
                    color: 'var(--text)', textDecoration: 'none', overflowWrap: 'anywhere',
                  }}
                >
                  <span style={{ fontSize: 15, fontWeight: item.readAt ? 500 : 700 }}>{notificationText(item)}</span>
                  <VisitorTime value={item.startsAt} />
                  {item.reason && <span style={{ display: 'block', marginTop: 4, fontSize: 14, color: 'var(--text-dim)' }}>Причина: {item.reason}</span>}
                  <span style={{ display: 'block', marginTop: 6, fontSize: 13, color: 'var(--text-muted)' }}>
                    {!item.readAt && 'Нове · '}
                    {formatKyivDateTime(item.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {loading ? (
          <p style={{ color: 'var(--text-muted)', marginTop: 16 }}>Завантаження сповіщень…</p>
        ) : items.length === 0 && !error ? (
          <p style={{ color: 'var(--text-dim)' }}>Поки що сповіщень немає. Тут зʼявляться відповіді на заявки та зміни в іграх.</p>
        ) : page < totalPages ? (
          <button type="button" onClick={() => void load(page + 1)} className="btn btn--secondary" style={{ marginTop: 20 }}>
            Показати ще
          </button>
        ) : null}
      </main>
      <Footer />
    </>
  );
}

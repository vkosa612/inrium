'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import {
  apiGetNotifications,
  apiMarkAllNotificationsRead,
  apiMarkNotificationRead,
  type AppNotification,
} from '@/lib/api';
import { formatGameDate } from '@/lib/game-labels';
import { formatApiError } from '@/lib/formatApiError';

export default function NotificationsPageClient() {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiGetNotifications();
      setItems(data.items);
      setUnread(data.unread);
    } catch (err) {
      setError(formatApiError(err, 'Не вдалося завантажити сповіщення'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function markOne(id: string) {
    const data = await apiMarkNotificationRead(id);
    setItems(data.items);
    setUnread(data.unread);
  }

  async function markAll() {
    const data = await apiMarkAllNotificationsRead();
    setItems(data.items);
    setUnread(data.unread);
  }

  return (
    <>
      <Header />
      <main style={{ maxWidth: 720, margin: '0 auto', padding: '32px 24px 80px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', marginBottom: 20 }}>
          <div>
            <h1 style={{ fontSize: 26, fontWeight: 800, margin: '0 0 6px' }}>Сповіщення</h1>
            <p style={{ margin: 0, color: 'var(--text-dim)', fontSize: 14 }}>
              {unread > 0 ? `${unread} непрочитаних` : 'Немає непрочитаних'}
            </p>
          </div>
          {unread > 0 && (
            <button type="button" className="btn btn--ghost" onClick={() => void markAll()}>
              Позначити всі як прочитані
            </button>
          )}
        </div>
        {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Завантаження…</p>
        ) : items.length === 0 ? (
          <p style={{ color: 'var(--text-dim)' }}>Сповіщень поки немає.</p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {items.map((item) => (
              <li
                key={item.id}
                style={{
                  padding: '16px 18px',
                  borderRadius: 12,
                  border: '1px solid var(--border)',
                  background: item.readAt ? 'var(--bg-card)' : 'rgba(16,185,129,0.08)',
                }}
              >
                <strong>{item.title}</strong>
                <p style={{ margin: '6px 0', color: 'var(--text-dim)', fontSize: 14 }}>{item.body}</p>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                  <span>{formatGameDate(item.createdAt)}</span>
                  {item.href && <Link href={item.href}>Відкрити</Link>}
                  {!item.readAt && (
                    <button type="button" onClick={() => void markOne(item.id)} style={{ background: 'none', border: 0, color: 'var(--accent-text)', cursor: 'pointer' }}>
                      Прочитано
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
      <Footer />
    </>
  );
}

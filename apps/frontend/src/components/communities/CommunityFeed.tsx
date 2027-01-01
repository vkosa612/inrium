'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { buttonStyle, cardStyle, ErrorNote } from '@/components/Panel';
import { loadCommunityFeed, type FeedEntry, type FeedKind, type FeedPage } from '@/lib/community-feed';
import { formatApiError } from '@/lib/formatApiError';

interface Props {
  slug: string;
  kind: FeedKind;
  title: string;
  initial: FeedPage;
  /** Без тексту порожній розділ не показуємо зовсім. */
  empty?: string;
  /** Дія біля рядка, наприклад «Зняти тег». */
  action?: (entry: FeedEntry) => ReactNode;
}

/** Список ігор або статей спільноти: перша сторінка готова одразу, решта — за кнопкою. */
export default function CommunityFeed({ slug, kind, title, initial, empty, action }: Props) {
  const [more, setMore] = useState<FeedPage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const last = more.at(-1) ?? initial;
  // Нові матеріали зсувають сторінки, тож той самий рядок може прийти двічі.
  const items = [...new Map([initial, ...more].flatMap((p) => p.items).map((i) => [i.id, i])).values()];
  if (!items.length && !empty) return null;

  async function showMore() {
    setLoading(true);
    setError('');
    try {
      const next = await loadCommunityFeed(slug, kind, last.page + 1);
      setMore((prev) => [...prev, next]);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section style={{ marginTop: 40 }}>
      <h2 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 14px' }}>
        {title}
        {initial.total > 0 && ` (${initial.total})`}
      </h2>
      {!items.length && <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)' }}>{empty}</p>}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {items.map((entry) => (
          <li key={entry.id} style={{ ...cardStyle, padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ minWidth: 0 }}>
              <Link href={entry.href} style={{ fontWeight: 700, color: 'var(--text)' }}>{entry.title}</Link>
              <div style={{ marginTop: 4, fontSize: 13, color: 'var(--text-muted)' }}>{entry.note}</div>
            </div>
            {action?.(entry)}
          </li>
        ))}
      </ul>
      <ErrorNote>{error}</ErrorNote>
      {last.page < last.totalPages && (
        <button type="button" disabled={loading} onClick={() => void showMore()} style={{ ...buttonStyle, marginTop: 12 }}>
          {loading ? 'Завантаження…' : 'Показати ще'}
        </button>
      )}
    </section>
  );
}

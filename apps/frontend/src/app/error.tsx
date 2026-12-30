'use client';

import Link from 'next/link';

/** Тимчасовий збій (API недоступний). «Не знайдено» — окрема сторінка not-found. */
export default function ErrorPage() {
  return (
    <main style={{ maxWidth: 560, margin: '0 auto', padding: '96px 24px', textAlign: 'center' }}>
      <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 12, color: 'var(--text)' }}>Сторінка тимчасово недоступна</h1>
      <p style={{ fontSize: 15, lineHeight: 1.6, color: 'var(--text-dim)', marginBottom: 28 }}>
        Не вдалося завантажити дані. Спробуйте ще раз за хвилину.
      </p>
      <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>Спробувати ще раз</button>
        <Link href="/" className="btn btn--ghost">На головну</Link>
      </div>
    </main>
  );
}

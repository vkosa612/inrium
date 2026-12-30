'use client';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main style={{ maxWidth: 720, margin: '48px auto', padding: '0 24px' }}>
      <h1 style={{ fontSize: 28, fontWeight: 800 }}>Не вдалося завантажити сторінку</h1>
      <p style={{ color: 'var(--text-dim)' }}>{error.message || 'Сталася помилка. Спробуйте ще раз.'}</p>
      <button type="button" className="btn btn--primary" onClick={() => reset()}>
        Спробувати ще раз
      </button>
    </main>
  );
}

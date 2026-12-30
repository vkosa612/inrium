import Link from 'next/link';

export default function ApiErrorState({
  title,
  message,
  retryHref,
}: {
  title: string;
  message: string;
  retryHref: string;
}) {
  return (
    <div
      role="alert"
      style={{
        padding: 24,
        borderRadius: 12,
        border: '1px solid var(--border)',
        background: 'var(--bg-card)',
        color: 'var(--text)',
      }}
    >
      <h1 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 8px' }}>{title}</h1>
      <p style={{ color: 'var(--text-dim)', margin: '0 0 16px' }}>{message}</p>
      <Link href={retryHref} className="btn btn--primary">
        Спробувати ще раз
      </Link>
    </div>
  );
}

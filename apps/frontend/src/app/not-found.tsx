import Link from 'next/link';
import Header from '@/components/Header';
import Footer from '@/components/Footer';

export default function NotFound() {
  return (
    <>
      <Header />
      <main style={{ maxWidth: 720, margin: '48px auto', padding: '0 24px 80px' }}>
        <h1 style={{ fontSize: 28, fontWeight: 800 }}>Сторінку не знайдено</h1>
        <p style={{ color: 'var(--text-dim)' }}>Можливо, її видалили або посилання застаріло.</p>
        <Link href="/" className="btn btn--primary">На головну</Link>
      </main>
      <Footer />
    </>
  );
}

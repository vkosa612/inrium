import type { Metadata } from 'next';
import Link from 'next/link';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { apiGetSystemBySlug, resolveAbsoluteMediaUrl, resolveMediaUrl } from '@/lib/api';
import BookmarkButton from '@/components/BookmarkButton';
import CoverImage from '@/components/CoverImage';
import { COVER_ASPECT_RATIO, coverFocusFromEntity } from '@/lib/cover-focus';
import { SITE_URL } from '@/lib/site-config';
import { orNotFound } from '@/lib/or-not-found';

// Готова сторінка створюється при першому відкритті й живе до зміни даних (або 60 с).
export const revalidate = 60;
export const generateStaticParams = () => [];

const BASE_URL = SITE_URL;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const system = await apiGetSystemBySlug(slug);
    const description = system.shortDescription ?? `Ігрова система ${system.title} — огляд, правила, складність`;
    return {
      title: `${system.title} — Ігрові системи — INRIUM`,
      description,
      alternates: { canonical: `${BASE_URL}/systems/${slug}` },
      openGraph: {
        title: system.title,
        description,
        url: `${BASE_URL}/systems/${slug}`,
        type: 'article',
        ...(resolveAbsoluteMediaUrl(system.imageUrl)
          ? { images: [{ url: resolveAbsoluteMediaUrl(system.imageUrl)!, alt: system.title }] }
          : {}),
      },
      twitter: { card: 'summary_large_image', title: system.title, description },
    };
  } catch {
    return { title: 'Ігрова система — INRIUM' };
  }
}

const COMPLEXITY_COLOR: Record<string, string> = {
  'Початківець': '#10b981',
  'Середній': '#f59e0b',
  'Просунутий': '#ef4444',
  'Hardcore': '#a855f7',
};

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function SystemDetailPage({ params }: Props) {
  const { slug } = await params;

  const system = await orNotFound(apiGetSystemBySlug(slug));

  const complexityColor = COMPLEXITY_COLOR[system.complexity ?? ''] ?? '#6b7280';

  return (
    <>
      <Header />
      <main style={{ minHeight: '100vh' }}>
        <div style={{ maxWidth: 900, margin: '0 auto', padding: '40px 24px' }}>

          {/* Breadcrumb */}
          <nav style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-muted)', marginBottom: 32 }}>
            <Link href="/" style={{ color: 'inherit', textDecoration: 'none' }}>Головна</Link>
            <span>/</span>
            <Link href="/systems" style={{ color: 'inherit', textDecoration: 'none' }}>Ігрові системи</Link>
            <span>/</span>
            <span style={{ color: 'var(--text-dim)' }}>{system.title}</span>
          </nav>

          {/* Cover */}
          {resolveMediaUrl(system.imageUrl) && (
            <CoverImage
              src={resolveMediaUrl(system.imageUrl)!}
              alt={system.title}
              focus={coverFocusFromEntity(system)}
              aspectRatio={COVER_ASPECT_RATIO}
              radius={16}
              style={{ marginBottom: 32 }}
            />
          )}

          {/* Meta badges */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
            {system.genre && (
              <span style={{ fontSize: 12, fontWeight: 600, padding: '4px 14px', borderRadius: 20, color: 'var(--accent-text)', background: 'rgba(255,218,85,0.16)', border: '1px solid rgba(255,218,85,0.35)' }}>
                {system.genre}
              </span>
            )}
            {system.complexity && (
              <span style={{ fontSize: 12, fontWeight: 600, padding: '4px 14px', borderRadius: 20, color: complexityColor, background: `${complexityColor}18`, border: `1px solid ${complexityColor}30` }}>
                Рівень: {system.complexity}
              </span>
            )}
            <span style={{ fontSize: 12, color: 'var(--text-muted)', padding: '4px 0' }}>
              {system.publishedAt ? new Date(system.publishedAt).toLocaleDateString('uk-UA', { year: 'numeric', month: 'long', day: 'numeric' }) : ''}
            </span>
          </div>

          <div style={{ marginBottom: 16 }}>
            <BookmarkButton targetType="SYSTEM" targetId={system.id} />
          </div>

          {/* Title */}
          <h1 style={{ fontSize: 36, fontWeight: 800, color: 'var(--text)', lineHeight: 1.2, marginBottom: 16, letterSpacing: '-0.02em' }}>
            {system.title}
          </h1>

          {/* Short desc */}
          {system.shortDescription && (
            <p style={{ fontSize: 17, color: 'var(--text-dim)', lineHeight: 1.6, marginBottom: 32, borderLeft: '3px solid var(--accent-text)', paddingLeft: 16 }}>
              {system.shortDescription}
            </p>
          )}

          {/* Full description */}
          <article style={{ marginBottom: 40 }}>
            {system.description.split('\n').map((line, idx) =>
              line.trim() === '' ? <br key={idx} /> : (
                <p key={idx} style={{ fontSize: 15, color: 'var(--text-dim)', lineHeight: 1.8, marginBottom: 12 }}>
                  {line}
                </p>
              )
            )}
          </article>

          {/* Tags */}
          {system.tags.length > 0 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 40, paddingTop: 24, borderTop: '1px solid var(--border)' }}>
              {system.tags.map((tag) => (
                <span key={tag} style={{ fontSize: 12, color: 'var(--text-muted)', background: 'var(--bg-card)', border: '1px solid var(--border)', padding: '4px 12px', borderRadius: 20 }}>
                  #{tag}
                </span>
              ))}
            </div>
          )}

          {/* Back link */}
          <Link href="/systems" style={{ color: 'var(--accent-text)', textDecoration: 'none', fontSize: 14, fontWeight: 600 }}>
            ← Назад до ігрових систем
          </Link>
        </div>
      </main>
      <Footer />
    </>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { formatKyivDateTime } from '@inrium/shared';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import GameApplyButton from '@/components/GameApplyButton';
import ReportButton from '@/components/ReportButton';
import VisitorTime from '@/components/VisitorTime';
import MarkdownContent from '@/components/MarkdownContent';
import { apiGetGameBySlug, resolveMediaUrl } from '@/lib/api';
import { recruitmentStatusLabel } from '@/lib/game-labels';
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
    const game = await apiGetGameBySlug(slug);
    return {
      title: `${game.title} — Ігри — INRIUM`,
      description: game.description.slice(0, 160),
      alternates: { canonical: `${BASE_URL}/games/${slug}` },
    };
  } catch {
    return { title: 'Ігрова сесія — INRIUM' };
  }
}

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function GameDetailPage({ params }: Props) {
  const { slug } = await params;

  const game = await orNotFound(apiGetGameBySlug(slug));

  const coverSrc = resolveMediaUrl(game.coverImageUrl);

  return (
    <>
      <Header />
      <main style={{ maxWidth: 800, margin: '0 auto', padding: '40px 24px 80px' }}>
        <Link href="/games" style={{ color: 'var(--accent-text)', fontSize: 13, textDecoration: 'none' }}>
          ← Усі ігри
        </Link>

        {coverSrc && (
          <CoverImage
            src={coverSrc}
            alt={game.title}
            focus={coverFocusFromEntity(game)}
            aspectRatio={COVER_ASPECT_RATIO}
            radius={12}
            style={{ marginTop: 16, marginBottom: 8, border: '1px solid var(--border)' }}
          />
        )}

        <h1 style={{ fontSize: 32, fontWeight: 800, margin: '16px 0 8px' }}>{game.title}</h1>
        <p style={{ color: 'var(--success)', fontSize: 14, marginBottom: 24 }}>
          {recruitmentStatusLabel(game.status)}
        </p>

        <div
          style={{
            display: 'grid',
            gap: 12,
            marginBottom: 32,
            padding: 20,
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            fontSize: 14,
            color: 'var(--text-dim)',
          }}
        >
          <div>
            📅 <strong style={{ color: 'var(--text)' }}>{formatKyivDateTime(game.startsAt, { weekday: true })}</strong>
            <VisitorTime value={game.startsAt} />
          </div>
          <div>
            🧙 Майстер:{' '}
            {game.master.noProfile ? game.master.displayName : (
              <Link href={`/users/${game.master.id}`} style={{ color: 'var(--accent-text)' }}>
                {game.master.displayName}
              </Link>
            )}
          </div>
          {game.gameSystem && (
            <div>
              🎲 Система:{' '}
              <Link href={`/systems/${game.gameSystem.slug}`} style={{ color: 'var(--accent-text)' }}>
                {game.gameSystem.title}
              </Link>
            </div>
          )}
          {game.community && (
            <div>
              🏰 Спільнота:{' '}
              <Link href={`/communities/${game.community.slug}`} style={{ color: 'var(--accent-text)' }}>
                {game.community.name}
              </Link>
            </div>
          )}
          {game.maxPlayers != null && (
            <div>
              👥 Гравці: {game.approvedCount} / {game.maxPlayers}
            </div>
          )}
        </div>

        <div style={{ marginBottom: 32 }}>
          <MarkdownContent content={game.description} />
        </div>

        <GameApplyButton gameId={game.id} gameSlug={game.slug} gameStatus={game.status} masterId={game.master.id} />

        <section style={{ marginTop: 48 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 16 }}>Учасники</h2>
          {game.applications.length === 0 ? (
            <p style={{ fontSize: 14, color: 'var(--text-muted)', margin: 0 }}>
              Поки що немає схвалених гравців.
            </p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {game.applications.map((app) => (
                <li
                  key={app.id}
                  style={{
                    padding: '10px 14px',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    fontSize: 14,
                  }}
                >
                  Гравець:{' '}
                  {app.user.noProfile ? app.user.displayName : (
                    <Link href={`/users/${app.user.id}`} style={{ color: 'var(--accent-text)', fontWeight: 600, textDecoration: 'none' }}>
                      {app.user.displayName}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        <div style={{ marginTop: 40 }}>
          <ReportButton targetType="GAME" targetId={game.id} ownerId={game.master.id} />
        </div>
      </main>
      <Footer />
    </>
  );
}

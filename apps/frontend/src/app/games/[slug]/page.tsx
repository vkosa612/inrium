import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import GameApplyButton from '@/components/GameApplyButton';
import MarkdownContent from '@/components/MarkdownContent';
import { apiGetGameBySlug, resolveMediaUrl } from '@/lib/api';
import { apiErrorMessage, isNotFoundError } from '@/lib/api-error';
import { formatDateTime } from '@/lib/datetime';
import ApiErrorState from '@/components/ApiErrorState';
import {
  formatAvailableSeats,
  formatGamePrice,
  formatOccupancy,
  recruitmentStatusLabelFor,
} from '@/lib/game-display';
import CoverImage from '@/components/CoverImage';
import { COVER_ASPECT_RATIO, coverFocusFromEntity } from '@/lib/cover-focus';
import { SITE_URL } from '@/lib/site-config';

export const dynamic = 'force-dynamic';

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

function formatDate(d: string | null, timeZone?: string | null) {
  return formatDateTime(d, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  });
}

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function GameDetailPage({ params }: Props) {
  const { slug } = await params;

  let game;
  try {
    game = await apiGetGameBySlug(slug);
  } catch (error) {
    if (isNotFoundError(error)) notFound();
    return (
      <>
        <Header />
        <main style={{ maxWidth: 800, margin: '0 auto', padding: '40px 24px 80px' }}>
          <ApiErrorState
            title="Не вдалося завантажити гру"
            message={apiErrorMessage(error, 'Сервер ігор тимчасово недоступний.')}
            retryHref={`/games/${slug}`}
          />
        </main>
        <Footer />
      </>
    );
  }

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
          {recruitmentStatusLabelFor(game)}
        </p>
        {game.beginnerFriendly && <p className="game-badge" style={{ display: 'inline-flex', marginBottom: 16 }}>Для новачків</p>}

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
          <div>📅 <strong style={{ color: 'var(--text)' }}>{formatDate(game.startsAt, game.timeZone)}</strong></div>
          <div>
            🧙 Майстер:{' '}
            <Link href={`/users/${game.master.id}`} style={{ color: 'var(--accent-text)' }}>
              {game.master.displayName}
            </Link>
          </div>
          {game.gameSystem && (
            <div>
              🎲 Система:{' '}
              <Link href={`/systems/${game.gameSystem.slug}`} style={{ color: 'var(--accent-text)' }}>
                {game.gameSystem.title}
              </Link>
            </div>
          )}
          <div>
            👥 Учасники / місткість: {formatOccupancy(game)}
          </div>
          <div>🎟️ {formatAvailableSeats(game)}</div>
          <div>💳 Вартість: <strong style={{ color: 'var(--text)' }}>{formatGamePrice(game)}</strong></div>
          <div>
            Для новачків: {game.beginnerFriendly ? 'так, майстер приймає гравців без досвіду' : 'не позначено'}
          </div>
        </div>

        <div style={{ marginBottom: 32 }}>
          <MarkdownContent content={game.description} />
        </div>

        <GameApplyButton gameId={game.id} gameSlug={game.slug} gameStatus={game.status} masterId={game.master.id} canApply={game.canApply} />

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
                  <Link href={`/users/${app.user.id}`} style={{ color: 'var(--accent-text)', fontWeight: 600, textDecoration: 'none' }}>
                    {app.user.displayName}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      <Footer />
    </>
  );
}

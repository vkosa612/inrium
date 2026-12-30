import Link from 'next/link';
import CoverImage from '@/components/CoverImage';
import { resolveMediaUrl, type GameListItem } from '@/lib/api';
import { coverFocusFromEntity } from '@/lib/cover-focus';
import { formatApprovedPlayerNames } from '@/lib/game-labels';
import { formatDateTime } from '@/lib/datetime';
import {
  formatAvailableSeats,
  formatGamePrice,
  formatOccupancy,
  occupancyOf,
  recruitmentStatusLabelFor,
} from '@/lib/game-display';

function formatDate(d: string | null, timeZone?: string | null) {
  return formatDateTime(d, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  });
}

export default function CatalogGameCard({ game }: { game: GameListItem }) {
  const playersLine = formatApprovedPlayerNames(game.approvedPlayers ?? []);
  const coverSrc = resolveMediaUrl(game.coverImageUrl);
  const occupancy = occupancyOf(game);
  const price = formatGamePrice(game);

  return (
    <Link href={`/games/${game.slug}`} aria-label={game.title} style={{ textDecoration: 'none', display: 'block' }}>
      <article
        className="card-hover catalog-game-card"
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 14,
          overflow: 'hidden',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {coverSrc ? (
          <CoverImage src={coverSrc} alt="" focus={coverFocusFromEntity(game)} height={140} />
        ) : (
          <div
            style={{
              width: '100%',
              height: 100,
              background: 'linear-gradient(135deg, rgba(255,218,85,0.16) 0%, rgba(247,151,31,0.08) 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 32,
            }}
            aria-hidden
          >
            🎲
          </div>
        )}
        <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                padding: '2px 10px',
                borderRadius: 20,
                color: occupancy.canApply ? 'var(--success)' : 'var(--text-muted)',
                background: occupancy.canApply ? 'rgba(16,185,129,0.12)' : 'var(--bg-raised)',
                border: `1px solid ${occupancy.canApply ? 'rgba(16,185,129,0.25)' : 'var(--border)'}`,
              }}
            >
              {recruitmentStatusLabelFor(game)}
            </span>
            {game.beginnerFriendly && <span className="game-badge">Для новачків</span>}
            {game.gameSystem && (
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{game.gameSystem.title}</span>
            )}
          </div>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)', margin: 0 }}>{game.title}</h2>
          <p className="catalog-game-card__price">{price}</p>
          <p className="line-clamp-3" style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.6, margin: 0, flex: 1 }}>
            {game.description}
          </p>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            <div>📅 {formatDate(game.startsAt, game.timeZone)}</div>
            <div style={{ marginTop: 4 }}>🧙 {game.master.displayName}</div>
            <div style={{ marginTop: 4 }}>
              Гравці: {formatOccupancy(game)} · {formatAvailableSeats(game)}
            </div>
            {playersLine && (
              <div style={{ marginTop: 4, color: 'var(--text-dim)' }}>👥 {playersLine}</div>
            )}
          </div>
        </div>
      </article>
    </Link>
  );
}

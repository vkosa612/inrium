import Link from 'next/link';
import { formatKyivDate, formatKyivDateTime } from '@inrium/shared';
import Avatar from '@/components/Avatar';
import CoverImage from '@/components/CoverImage';
import Icon from '@/components/Icon';
import { resolveMediaUrl, type Community, type ContentItem, type GameListItem, type GameSystem } from '@/lib/api';
import { coverFocusFromEntity } from '@/lib/cover-focus';
import { recruitmentStatusLabel } from '@/lib/game-labels';
import { markdownToText } from '@/lib/markdown-text';

const TYPE_LABEL: Record<string, string> = {
  NEWS: 'Новини', ARTICLE: 'Стаття', GAME_SYSTEM: 'Ігрова система', KIT: 'Матеріал', HELP_PAGE: 'Довідка',
};

/** Більше місць — лише числом, щоб позначки не розпирали картку. */
const MAX_SEAT_MARKS = 8;

function CardMedia({ url, entity }: { url: string | null | undefined; entity: Parameters<typeof coverFocusFromEntity>[0] }) {
  const src = resolveMediaUrl(url);
  return (
    <div className="home-card__media">
      {src && <CoverImage src={src} alt="" focus={coverFocusFromEntity(entity)} style={{ position: 'absolute', inset: 0 }} />}
    </div>
  );
}

function Seats({ taken, total }: { taken: number; total: number | null }) {
  if (total == null) return <span>Гравців: {taken}</span>;
  return (
    <>
      {total <= MAX_SEAT_MARKS && (
        <span className="home-card__seats" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => <i key={i} className={i < taken ? 'is-taken' : undefined} />)}
        </span>
      )}
      <span>{taken} / {total} гравців</span>
    </>
  );
}

export function GameCard({ game }: { game: GameListItem }) {
  return (
    <article className="home-card home-card--game">
      <CardMedia url={game.coverImageUrl} entity={game} />
      {game.gameSystem && <div className="home-card__band">{game.gameSystem.title}</div>}
      <div className="home-card__body">
        <div className="home-card__head">
          {game.startsAt
            ? <time dateTime={game.startsAt} className="home-card__date">{formatKyivDateTime(game.startsAt)}</time>
            : <span className="home-card__date">{formatKyivDateTime(null)}</span>}
          <h3 className="home-card__title">{game.title}</h3>
        </div>
        <div className="home-card__meta">
          <span className={`home-card__status${game.status === 'OPEN' ? ' is-open' : ''}`}>{recruitmentStatusLabel(game.status)}</span>
        </div>
        <p className="home-card__text line-clamp-3">{game.description}</p>
        <div className="home-card__footer">
          <div className="home-card__master">
            <Avatar name={game.master.displayName} src={game.master.avatarUrl} size={42} />
            <span>{game.master.displayName}</span>
          </div>
          <div className="home-card__players"><Seats taken={game.approvedCount} total={game.maxPlayers} /></div>
          <Link href={`/games/${game.slug}`} aria-label={`Деталі гри: ${game.title}`} className="btn btn--primary home-card__link">
            Деталі гри
          </Link>
        </div>
      </div>
    </article>
  );
}

export function ContentCard({ item }: { item: ContentItem }) {
  return (
    <article className="home-card">
      <CardMedia url={item.coverImageUrl} entity={item} />
      <div className="home-card__band home-card__band--small">{TYPE_LABEL[item.type] ?? item.type}</div>
      <div className="home-card__body">
        <h3 className="home-card__title home-card__title--small">
          <Link href={`/content/${item.slug}`} className="home-card__link">{item.title}</Link>
        </h3>
        {item.excerpt && <p className="home-card__text line-clamp-2">{item.excerpt}</p>}
        <div className="home-card__note">
          {[formatKyivDate(item.publishedAt ?? item.createdAt, 'short'), item.author?.displayName].filter(Boolean).join(' · ')}
        </div>
      </div>
    </article>
  );
}

export function SystemCard({ system }: { system: GameSystem }) {
  return (
    <article className="home-card">
      <CardMedia url={system.imageUrl} entity={system} />
      <h3 className="home-card__band">
        <Link href={`/systems/${system.slug}`} className="home-card__link">{system.title}</Link>
      </h3>
      <div className="home-card__body">
        {(system.genre || system.complexity) && (
          <div className="home-card__meta">
            {[system.genre, system.complexity].filter(Boolean).map((tag) => <span key={tag} className="home-card__tag">{tag}</span>)}
          </div>
        )}
        {system.shortDescription && <p className="home-card__text line-clamp-3">{system.shortDescription}</p>}
      </div>
    </article>
  );
}

const FEED_LABEL: Record<string, string> = {
  NEWS: 'Новини', ARTICLE: 'Стаття',
};

/** Рядок портальної стрічки: тип, заголовок, дата. Лише поля з API. */
export function FeedItem({ item }: { item: ContentItem }) {
  const src = resolveMediaUrl(item.coverImageUrl);
  return (
    <Link href={`/content/${item.slug}`} className="home-feed__item">
      <span className="home-feed__media">
        {src && <CoverImage src={src} alt="" focus={coverFocusFromEntity(item)} style={{ position: 'absolute', inset: 0 }} />}
      </span>
      <span className="home-feed__body">
        <span className="home-feed__type">{FEED_LABEL[item.type] ?? item.type}</span>
        <span className="home-feed__title">{item.title}</span>
        {item.excerpt && <span className="home-feed__excerpt line-clamp-2">{item.excerpt}</span>}
        <span className="home-feed__meta">
          {[formatKyivDate(item.publishedAt ?? item.createdAt, 'short'), item.author?.displayName].filter(Boolean).join(' · ')}
        </span>
      </span>
    </Link>
  );
}

export function CommunityCard({ community }: { community: Pick<Community, 'name' | 'slug' | 'description' | 'coverImageUrl' | 'coverPositionX' | 'coverPositionY' | 'coverScale'> }) {
  return (
    <article className="home-card">
      <CardMedia url={community.coverImageUrl} entity={community} />
      <h3 className="home-card__band home-card__band--small">
        <Link href={`/communities/${community.slug}`} className="home-card__link">{community.name}</Link>
      </h3>
      <div className="home-card__body">
        {community.description && <p className="home-card__text line-clamp-3">{markdownToText(community.description)}</p>}
      </div>
    </article>
  );
}

/** Рядок списку новин/статей/довідки. */
export function ListItem({ href, title, note, image }: { href: string; title: string; note?: string | null; image?: ContentItem }) {
  const src = resolveMediaUrl(image?.coverImageUrl);
  return (
    <Link href={href} className="home-list__item">
      {src && <CoverImage src={src} alt="" focus={coverFocusFromEntity(image)} aspectRatio={16 / 9} radius={8} style={{ width: 112 }} />}
      <span className="home-list__text">
        <span className="home-list__title">{title}</span>
        {note && <span className="home-list__note line-clamp-2">{note}</span>}
      </span>
      <Icon name="chevronRight" size={18} />
    </Link>
  );
}

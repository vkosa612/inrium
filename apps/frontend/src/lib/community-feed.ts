import { formatKyivDate, formatKyivDateTime } from '@inrium/shared';
import { apiGetGames, fetchContent, type ContentItem, type GameListItem } from '@/lib/api';
import { recruitmentStatusLabel } from '@/lib/game-labels';

export type FeedKind = 'upcoming' | 'past' | 'articles';

export interface FeedEntry {
  id: string;
  title: string;
  href: string;
  note: string;
}

export interface FeedPage {
  items: FeedEntry[];
  total: number;
  page: number;
  totalPages: number;
}

const PAGE_SIZE = 10;

const gameEntry = (kind: FeedKind) => (game: GameListItem): FeedEntry => ({
  id: game.id,
  title: game.title,
  href: `/games/${game.slug}`,
  note: [
    formatKyivDateTime(game.startsAt),
    `Майстер: ${game.master.displayName}`,
    ...(kind === 'upcoming' ? [recruitmentStatusLabel(game.status)] : []),
  ].join(' · '),
});

const articleEntry = (article: ContentItem): FeedEntry => ({
  id: article.id,
  title: article.title,
  href: `/content/${article.slug}`,
  note: [formatKyivDate(article.publishedAt ?? article.createdAt), article.author?.displayName].filter(Boolean).join(' · '),
});

/** Публічні ігри або статті спільноти. Працює і на сервері, і в браузері. */
export async function loadCommunityFeed(slug: string, kind: FeedKind, page = 1): Promise<FeedPage> {
  const query = { community: slug, page, limit: PAGE_SIZE };
  if (kind === 'articles') {
    const { items, total, totalPages } = await fetchContent({ ...query, type: 'ARTICLE' });
    return { items: items.map(articleEntry), total, page, totalPages };
  }
  const { items, total, totalPages } = await apiGetGames({ ...query, when: kind });
  return { items: items.map(gameEntry(kind)), total, page, totalPages };
}

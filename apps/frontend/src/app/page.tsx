import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Suspense } from 'react';
import Link from 'next/link';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { HomeBannerFallback } from '@/components/HomeBanner';
import BannerSlider from '@/components/banner/BannerSlider';
import Icon from '@/components/Icon';
import { CommunityCard, ContentCard, FeedItem, GameCard, ListItem, SystemCard } from '@/components/home/HomeCards';
import GameFilters from '@/components/games/GameFilters';
import ApiErrorState from '@/components/ApiErrorState';
import { apiErrorMessage } from '@/lib/api-error';
import { gameFiltersToQuery, gamesCatalogHref, hasActiveGameFilters, readGameFilters } from '@/lib/game-filters';
import { isSparseBannerDocument } from '@/lib/banner-document';
import { coverFocusFromEntity } from '@/lib/cover-focus';
import type { HeroMedia } from '@/components/banner/EditorialHero';
import {
  apiGetGames,
  apiGetHome,
  apiGetHomeBannerSlides,
  apiGetHomeBlocks,
  apiGetSystems,
  resolveMediaUrl,
  type ContentItem,
  type GameListItem,
  type HomeData,
  type HomePageBlock,
} from '@/lib/api';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'INRIUM — платформа для настільних рольових ігор',
  description: 'INRIUM — ігрові системи, новини та матеріали для гравців і майстрів TTRPG.',
  openGraph: {
    title: 'INRIUM — платформа для настільних рольових ігор',
    description: 'INRIUM — ігрові системи, новини та матеріали для гравців і майстрів TTRPG.',
    type: 'website',
  },
};

/** Лише коли API секцій недоступний. Порожня відповідь означає, що адміністратор усе вимкнув. */
const DEFAULT_HOME_BLOCKS: HomePageBlock[] = [
  { id: 'fb-games', type: 'GAMES', title: 'Ігрові сесії', subtitle: null, position: 0, enabled: true },
  { id: 'fb-featured', type: 'FEATURED_GRID', title: 'Рекомендовано', subtitle: null, position: 1, enabled: true },
  { id: 'fb-news', type: 'LATEST_NEWS', title: 'Останні новини', subtitle: null, position: 2, enabled: true },
  { id: 'fb-systems', type: 'GAME_SYSTEMS', title: 'Ігрові системи', subtitle: null, position: 4, enabled: true },
  { id: 'fb-communities', type: 'COMMUNITIES', title: 'Спільноти', subtitle: null, position: 5, enabled: true },
  { id: 'fb-help', type: 'HELP', title: 'Довідка', subtitle: null, position: 6, enabled: true },
];

const EMPTY_HOME: HomeData = {
  featured: [], latestNews: [], latestArticles: [], systems: [], helpItems: [], games: [], communities: [],
  stats: { news: 0, articles: 0, systems: 0, help: 0, games: 0, communities: 0 },
};

interface SectionProps {
  title: string;
  href: string;
  linkLabel: string;
  count?: number;
  primary?: boolean;
  empty?: string | false;
  children: ReactNode;
}

function Section({ title, href, linkLabel, count, primary = false, empty, children }: SectionProps) {
  return (
    <section>
      <div className="home-section__head">
        <h2 className="home-section__title">
          {title}
          {Boolean(count) && <span className="home-section__count">{count}</span>}
        </h2>
        <Link href={href} className={`btn ${primary ? 'btn--primary' : 'btn--ghost'}`}>
          {linkLabel} <Icon name="chevronRight" size={16} />
        </Link>
      </div>
      {empty ? <p className="home-section__empty">{empty}</p> : children}
    </section>
  );
}

function Feed({ items }: { items: ContentItem[] }) {
  return <div className="home-feed">{items.map((item) => <FeedItem key={item.id} item={item} />)}</div>;
}

export default async function HomePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = readGameFilters(searchParams ? await searchParams : {});
  const [data, blocks, slides, gamesResult, systemsResult] = await Promise.all([
    apiGetHome().catch(() => null),
    apiGetHomeBlocks().catch(() => DEFAULT_HOME_BLOCKS),
    apiGetHomeBannerSlides().catch(() => []),
    apiGetGames({ ...gameFiltersToQuery(filters), page: 1, limit: 6 }).then(
      (result) => ({ ok: true as const, result }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
    apiGetSystems({ limit: 100 }).catch(() => null),
  ]);

  const home: HomeData = {
    ...EMPTY_HOME,
    ...(data ?? {}),
    communities: data?.communities ?? [],
    stats: { ...EMPTY_HOME.stats, ...(data?.stats ?? {}) },
  };
  const enabled = [...blocks].filter((block) => block.enabled).sort((a, b) => a.position - b.position);
  const popularEnabled = enabled.some((block) => block.type === 'POPULAR_ARTICLES');
  const richBanner = slides.some((slide) => !isSparseBannerDocument(slide.document));
  const editorialHero = slides.length === 0 || !richBanner;
  const railItems = [...home.featured, ...home.latestNews, ...home.latestArticles]
    .filter((item, index, list) => list.findIndex((entry) => entry.id === item.id) === index);
  const coveredRail = railItems.filter((item) => item.coverImageUrl);
  const rail = (coveredRail.length > 0 ? coveredRail : railItems).slice(0, 8);
  const coverItem = rail.find((item) => item.coverImageUrl) ?? null;
  const gamesFailed = !gamesResult.ok;
  const listedGames: GameListItem[] = gamesResult.ok ? gamesResult.result.items : [];
  const listedGamesCount = gamesResult.ok ? gamesResult.result.total : 0;
  const gameSystems = systemsResult?.items.map((system) => ({ id: system.id, title: system.title })) ?? [];
  const gamesFiltered = hasActiveGameFilters(filters);
  const coverGame = listedGames.find((game) => game.coverImageUrl) ?? home.games.find((game) => game.coverImageUrl) ?? null;
  const coverItemSrc = resolveMediaUrl(coverItem?.coverImageUrl);
  const coverGameSrc = resolveMediaUrl(coverGame?.coverImageUrl);
  const heroMedia: HeroMedia | null = coverItem && coverItemSrc
    ? { src: coverItemSrc, focus: coverFocusFromEntity(coverItem) }
    : coverGame && coverGameSrc
      ? { src: coverGameSrc, focus: coverFocusFromEntity(coverGame) }
      : null;

  function renderBlock(block: HomePageBlock) {
    switch (block.type) {
      case 'GAMES':
        return (
          <Section
            key={block.id}
            title={block.title}
            href={gamesCatalogHref(filters)}
            linkLabel="Усі ігри"
            count={listedGamesCount}
            primary
          >
            <Suspense fallback={null}>
              <GameFilters systems={gameSystems} variant="home" />
            </Suspense>
            {gamesFailed ? (
              <ApiErrorState
                title="Не вдалося завантажити ігри"
                message={apiErrorMessage(gamesResult.ok ? null : gamesResult.error, 'Сервер ігор тимчасово недоступний.')}
                retryHref="/"
              />
            ) : listedGames.length === 0 ? (
              <p className="home-section__empty">
                {gamesFiltered ? 'За цими фільтрами ігор не знайдено' : 'Оголошень про ігри поки немає'}
              </p>
            ) : (
              <div className="home-games">{listedGames.map((game) => <GameCard key={game.id} game={game} />)}</div>
            )}
          </Section>
        );
      case 'FEATURED_GRID':
        if (home.featured.length === 0) return null;
        return (
          <Section key={block.id} title={block.title} href="/articles" linkLabel="Усі статті">
            <div className="home-grid">{home.featured.map((item) => <ContentCard key={item.id} item={item} />)}</div>
          </Section>
        );
      case 'LATEST_NEWS':
        return (
          <div key={block.id} className="home-sections__stack">
            <Section title={block.title} href="/news" linkLabel="Усі новини" count={home.stats.news} empty={home.latestNews.length === 0 && 'Новин поки немає'}>
              <Feed items={home.latestNews} />
            </Section>
            {!popularEnabled && (
              <Section title="Статті" href="/articles" linkLabel="Усі статті" count={home.stats.articles} empty={home.latestArticles.length === 0 && 'Статей поки немає'}>
                <Feed items={home.latestArticles} />
              </Section>
            )}
          </div>
        );
      case 'POPULAR_ARTICLES':
        return (
          <Section key={block.id} title={block.title} href="/articles" linkLabel="Усі статті" count={home.stats.articles} empty={home.latestArticles.length === 0 && 'Статей поки немає'}>
            <div className="home-grid">{home.latestArticles.map((item) => <ContentCard key={item.id} item={item} />)}</div>
          </Section>
        );
      case 'GAME_SYSTEMS':
        return (
          <Section key={block.id} title={block.title} href="/systems" linkLabel="Усі системи" count={home.stats.systems} empty={home.systems.length === 0 && 'Систем поки немає'}>
            <div className="home-grid">{home.systems.map((system) => <SystemCard key={system.id} system={system} />)}</div>
          </Section>
        );
      case 'COMMUNITIES':
        return (
          <Section key={block.id} title={block.title} href="/communities" linkLabel="Усі спільноти" count={home.stats.communities} empty={home.communities.length === 0 && 'Опублікованих спільнот поки немає'}>
            <div className="home-grid">{home.communities.map((community) => <CommunityCard key={community.id} community={community} />)}</div>
          </Section>
        );
      case 'HELP':
        return (
          <Section key={block.id} title={block.title} href="/help" linkLabel="Уся довідка" count={home.stats.help} empty={home.helpItems.length === 0 && 'Матеріалів довідки поки немає'}>
            <div className="home-list">
              {home.helpItems.map((item) => (
                <ListItem key={item.id} href={`/help/${item.slug}`} title={item.title} note={item.excerpt} />
              ))}
            </div>
          </Section>
        );
      default:
        return null;
    }
  }

  return (
    <>
      <Header overlay={editorialHero} />
      <main className="home-page">
        {slides.length > 0 ? (
          <div className={richBanner ? 'home-hero' : 'home-hero home-hero--editorial'}>
            <BannerSlider slides={slides} rail={rail} media={heroMedia} />
          </div>
        ) : (
          <HomeBannerFallback rail={rail} media={heroMedia} />
        )}
        <div className="page-container home-sections">
          {enabled.map(renderBlock)}
        </div>
      </main>
      <Footer />
    </>
  );
}

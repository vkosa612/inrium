import type { Metadata } from 'next';
import { Suspense } from 'react';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import PaginationWrapper from '@/components/PaginationWrapper';
import CatalogGameCard from '@/components/games/CatalogGameCard';
import GameFilters from '@/components/games/GameFilters';
import { apiGetGames, apiGetSystems, type GameListItem } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-error';
import ApiErrorState from '@/components/ApiErrorState';
import { gameFiltersToQuery, hasActiveGameFilters, readGameFilters } from '@/lib/game-filters';

export const dynamic = 'force-dynamic';

const ITEMS_PER_PAGE = 12;

export const metadata: Metadata = {
  title: 'Ігрові сесії — INRIUM',
  description: 'Відкриті настільні RPG-сесії: знайдіть гру або станьте майстром.',
};

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function GamesPage({ searchParams }: Props) {
  const sp = await searchParams;
  const filters = readGameFilters(sp);
  const page = Math.max(1, parseInt(filters.page ?? '1', 10) || 1);

  let items: GameListItem[] = [];
  let total = 0;
  let totalPages = 1;
  let hasNextPage = false;
  let hasPrevPage = false;
  let systems: Array<{ id: string; title: string }> = [];
  let loadError: unknown = null;

  try {
    const result = await apiGetGames({ ...gameFiltersToQuery(filters), page, limit: ITEMS_PER_PAGE });
    items = result.items;
    total = result.total;
    totalPages = result.totalPages;
    hasNextPage = result.hasNextPage ?? false;
    hasPrevPage = result.hasPrevPage ?? false;
  } catch (error) {
    loadError = error;
  }

  try {
    const systemList = await apiGetSystems({ limit: 100 });
    systems = systemList.items.map((system) => ({ id: system.id, title: system.title }));
  } catch {
    /* Фільтр систем необов'язковий; помилка каталогу ігор обробляється окремо. */
  }

  const filtered = hasActiveGameFilters(filters);

  return (
    <>
      <Header />
      <main style={{ maxWidth: 1200, margin: '0 auto', padding: '32px 24px 80px' }}>
        <div style={{ marginBottom: 32 }}>
          <h1 style={{ fontSize: 32, fontWeight: 800, marginBottom: 8 }}>Ігрові сесії</h1>
          <p style={{ color: 'var(--text-dim)', fontSize: 15, margin: 0 }}>
            Відкриті настільні RPG-ігри від майстрів спільноти
            {total > 0 ? ` · ${total}` : ''}
          </p>
        </div>

        <Suspense fallback={<div style={{ height: 72 }} />}>
          <GameFilters systems={systems} />
        </Suspense>

        {loadError ? (
          <ApiErrorState
            title="Не вдалося завантажити каталог ігор"
            message={apiErrorMessage(loadError, 'Сервер ігор тимчасово недоступний.')}
            retryHref="/games"
          />
        ) : items.length === 0 ? (
          <p style={{ color: 'var(--text-dim)' }}>
            {filtered
              ? 'За цими фільтрами ігор не знайдено. Спробуйте змінити параметри або скинути фільтри.'
              : 'Наразі немає відкритих ігор. Загляньте пізніше!'}
          </p>
        ) : (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
                gap: 20,
                marginBottom: 32,
              }}
            >
              {items.map((game) => (
                <CatalogGameCard key={game.id} game={game} />
              ))}
            </div>
            <PaginationWrapper
              page={page}
              totalPages={totalPages}
              hasNextPage={hasNextPage}
              hasPrevPage={hasPrevPage}
              accentColor="var(--accent-solid)"
            />
          </>
        )}
      </main>
      <Footer />
    </>
  );
}

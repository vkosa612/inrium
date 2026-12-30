'use client';

import AdminRouteShell from '@/components/admin/AdminRouteShell';
import ManagedGames from '@/components/games/ManagedGames';
import { ErrorNote, ListFilters, ListPlaceholder, Pager, PanelPage } from '@/components/Panel';
import { usePagedList } from '@/hooks/usePagedList';
import { apiGetAdminGames } from '@/lib/api';
import { GAME_STATUS_LABEL } from '@/lib/game-labels';

function AdminGames() {
  const list = usePagedList(apiGetAdminGames, { page: 1, search: '', status: '' });
  return (
    <PanelPage title="Ігри" count={list.total} parent={{ label: 'Адмін', href: '/admin' }}>
      <ListFilters
        placeholder="Назва гри або імʼя майстра"
        onSearch={(search) => list.setFilter({ search })}
        filterLabel="Статус"
        filter={list.query.status}
        options={Object.entries(GAME_STATUS_LABEL)}
        onFilter={(status) => list.setFilter({ status })}
      />
      <ErrorNote>{list.error}</ErrorNote>
      {list.items.length > 0 ? (
        <ManagedGames admin games={list.items} onChanged={list.reload} onError={list.setError} />
      ) : (
        !list.error && <ListPlaceholder loading={list.loading} empty="Ігор не знайдено." />
      )}
      <Pager page={list.query.page} totalPages={list.totalPages} onPage={list.setPage} />
    </PanelPage>
  );
}

export default function AdminGamesPage() {
  return (
    <AdminRouteShell requirement="ADMIN">
      <AdminGames />
    </AdminRouteShell>
  );
}

'use client';

import { formatKyivDateTime } from '@inrium/shared';
import AdminRouteShell from '@/components/admin/AdminRouteShell';
import { cardStyle, ErrorNote, ListFilters, ListPlaceholder, Pager, PanelPage } from '@/components/Panel';
import { usePagedList } from '@/hooks/usePagedList';
import { ACTION_LABEL, actionDetails } from '@/lib/admin-actions';
import { apiGetAdminActions } from '@/lib/api';

function AdminActions() {
  const list = usePagedList(apiGetAdminActions, { page: 1, search: '', type: '' });
  return (
    <PanelPage title="Журнал дій" count={list.total} parent={{ label: 'Адмін', href: '/admin' }}>
      <ListFilters
        placeholder="Імʼя або пошта людини"
        onSearch={(search) => list.setFilter({ search })}
        filterLabel="Дія"
        filter={list.query.type}
        options={Object.entries(ACTION_LABEL)}
        onFilter={(type) => list.setFilter({ type })}
      />
      <ErrorNote>{list.error}</ErrorNote>
      {list.items.length === 0 && !list.error && <ListPlaceholder loading={list.loading} empty="Записів немає." />}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {list.items.map((action) => (
          <li key={action.id} style={{ ...cardStyle, padding: '12px 16px', fontSize: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <span>
                <strong>{ACTION_LABEL[action.type] ?? action.type}</strong>
                {`: ${action.target.name || 'без назви'}`}
              </span>
              <time dateTime={action.createdAt} style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {formatKyivDateTime(action.createdAt)}
              </time>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              {action.actor ? `${action.actor.displayName} (${action.actor.email})` : 'Команда на сервері'}
            </p>
            {actionDetails(action).map((line) => (
              <p key={line} style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-dim)' }}>{line}</p>
            ))}
            {action.reason && <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-dim)' }}>Причина: {action.reason}</p>}
          </li>
        ))}
      </ul>
      <Pager page={list.query.page} totalPages={list.totalPages} onPage={list.setPage} />
    </PanelPage>
  );
}

export default function AdminActionsPage() {
  return (
    <AdminRouteShell requirement="ADMIN">
      <AdminActions />
    </AdminRouteShell>
  );
}

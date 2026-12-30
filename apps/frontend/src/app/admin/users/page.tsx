'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { formatKyivDate, formatKyivDateTime } from '@inrium/shared';
import AdminRouteShell from '@/components/admin/AdminRouteShell';
import ReasonDialog from '@/components/games/ReasonDialog';
import {
  buttonStyle, cardStyle, dangerButtonStyle, ErrorNote, fieldStyle, ListFilters, ListPlaceholder, Pager, PanelPage,
} from '@/components/Panel';
import { useAuth } from '@/context/AuthContext';
import { usePagedList } from '@/hooks/usePagedList';
import {
  apiAdminUpdateUserRights, apiAdminUpdateUserRole, apiBlockUser, apiGetAdminUsers, apiGetBlockPreview, apiUnblockUser,
  type AdminUser, type AuthUser, type BlockPreview,
} from '@/lib/api';
import { formatApiError } from '@/lib/formatApiError';
import { roleLabel, userStatusLabel } from '@/lib/labels';

const ROLES: AuthUser['role'][] = ['PLAYER', 'GAME_MASTER', 'EDITOR', 'ADMIN'];
const RIGHTS = [['isModerator', 'Модератор'], ['isAuthor', 'Автор блогу']] as const;

type Dialog = { kind: 'role'; person: AdminUser; role: AuthUser['role'] } | { kind: 'block'; person: AdminUser };

function AdminUsers() {
  const { user } = useAuth();
  const initialSearch = useSearchParams().get('search') ?? '';
  const list = usePagedList(apiGetAdminUsers, { page: 1, search: initialSearch, status: '' });
  const [savingId, setSavingId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const closeDialog = useCallback(() => setDialog(null), []);

  async function save(person: AdminUser, action: () => Promise<unknown>) {
    setSavingId(person.id);
    try {
      await action();
      list.reload();
    } catch (err) {
      list.setError(`${person.displayName}: ${formatApiError(err, 'не вдалося зберегти зміну')}`);
    } finally {
      setSavingId(null);
    }
  }

  function changeRole(person: AdminUser, role: AuthUser['role']) {
    // Повний доступ до сайту дають і забирають лише після підтвердження.
    if (role === 'ADMIN' || person.role === 'ADMIN') setDialog({ kind: 'role', person, role });
    else void save(person, () => apiAdminUpdateUserRole(person.id, role));
  }

  return (
    <PanelPage title="Користувачі" count={list.total} parent={{ label: 'Адмін', href: '/admin' }}>
      {dialog?.kind === 'role' && (
        <ReasonDialog
          title={dialog.role === 'ADMIN' ? 'Дати повний доступ?' : 'Забрати роль адміністратора?'}
          reason="none"
          danger={dialog.role !== 'ADMIN'}
          confirmLabel={dialog.role === 'ADMIN' ? 'Зробити адміністратором' : 'Забрати роль'}
          onConfirm={async () => {
            await apiAdminUpdateUserRole(dialog.person.id, dialog.role);
            list.reload();
          }}
          onClose={closeDialog}
        >
          {dialog.person.displayName} ({dialog.person.email}):{' '}
          {dialog.role === 'ADMIN'
            ? 'зможе змінювати ролі, блокувати людей і редагувати все на сайті.'
            : `втратить доступ до керування сайтом. Нова роль: ${roleLabel(dialog.role)}.`}
        </ReasonDialog>
      )}
      {dialog?.kind === 'block' && <BlockDialog person={dialog.person} onDone={list.reload} onClose={closeDialog} />}

      <ListFilters
        placeholder="Пошта або імʼя"
        search={initialSearch}
        onSearch={(search) => list.setFilter({ search })}
        filterLabel="Статус"
        filter={list.query.status}
        options={[['ACTIVE', 'Активні'], ['BLOCKED', 'Заблоковані']]}
        onFilter={(status) => list.setFilter({ status })}
      />
      <ErrorNote>{list.error}</ErrorNote>
      {list.items.length === 0 && !list.error && <ListPlaceholder loading={list.loading} empty="Користувачів не знайдено." />}

      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {list.items.map((person) => {
          const isSelf = person.id === user?.id;
          const isAdmin = person.role === 'ADMIN';
          const locked = savingId === person.id || isSelf || person.status === 'DELETED';
          return (
            <li key={person.id} style={{ ...cardStyle, padding: '14px 18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontWeight: 700 }}>{person.displayName}{isSelf && ' (ви)'}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{person.email}</div>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'right' }}>
                  <span style={{ color: person.status === 'ACTIVE' ? 'var(--success)' : 'var(--danger)' }}>
                    {userStatusLabel(person.status)}
                  </span>
                  <br />
                  з {formatKyivDate(person.createdAt, 'short')}
                </div>
              </div>
              {person.status === 'BLOCKED' && (
                <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--danger)' }}>
                  Заблоковано{person.blockedAt && ` ${formatKyivDateTime(person.blockedAt)}`}. Причина: {person.blockReason ?? 'не вказана'}
                </p>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 12, flexWrap: 'wrap', fontSize: 13 }}>
                <select
                  aria-label={`Роль: ${person.displayName}`}
                  value={person.role}
                  disabled={locked}
                  onChange={(e) => changeRole(person, e.target.value as AuthUser['role'])}
                  style={{ ...fieldStyle, background: 'var(--bg)' }}
                >
                  {ROLES.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}
                </select>
                {isAdmin ? (
                  <span style={{ color: 'var(--text-muted)' }}>Має всі права</span>
                ) : RIGHTS.map(([right, label]) => (
                  <label key={right} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={person[right]}
                      disabled={locked}
                      onChange={(e) => void save(person, () => apiAdminUpdateUserRights(person.id, { [right]: e.target.checked }))}
                    />
                    {label}
                  </label>
                ))}
                {!isSelf && person.status === 'ACTIVE' && !isAdmin && (
                  <button type="button" disabled={locked} onClick={() => setDialog({ kind: 'block', person })} style={{ ...dangerButtonStyle, marginLeft: 'auto' }}>
                    Заблокувати
                  </button>
                )}
                {person.status === 'BLOCKED' && (
                  <button type="button" disabled={locked} onClick={() => void save(person, () => apiUnblockUser(person.id))} style={{ ...buttonStyle, marginLeft: 'auto' }}>
                    Розблокувати
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Pager page={list.query.page} totalPages={list.totalPages} onPage={list.setPage} />
    </PanelPage>
  );
}

function BlockDialog({ person, onDone, onClose }: { person: AdminUser; onDone: () => void; onClose: () => void }) {
  const [preview, setPreview] = useState<BlockPreview | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    apiGetBlockPreview(person.id)
      .then((data) => active && setPreview(data))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [person.id]);

  return (
    <ReasonDialog
      title={`Заблокувати: ${person.displayName}?`}
      reason="required"
      reasonHint="Людина побачить причину, коли спробує увійти."
      confirmLabel="Заблокувати"
      ready={!!preview}
      onConfirm={async (reason) => {
        await apiBlockUser(person.id, reason);
        onDone();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>Людина одразу вийде з акаунта й не зможе увійти. Блокування діє, доки його не зняти.</p>
      {preview ? <BlockConsequences preview={preview} /> : (
        <p style={{ margin: '8px 0 0' }}>{failed ? 'Не вдалося порахувати наслідки. Закрийте вікно й спробуйте ще раз.' : 'Рахуємо наслідки…'}</p>
      )}
    </ReasonDialog>
  );
}

function BlockConsequences({ preview }: { preview: BlockPreview }) {
  const { cancelledGames, draftedGameCount, withdrawnApplicationCount } = preview;
  return (
    <>
      {cancelledGames.length > 0 && (
        <>
          <p style={{ margin: '8px 0 0' }}>Буде скасовано ігор: {cancelledGames.length}. Повернути їх не вийде, гравці отримають сповіщення.</p>
          <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
            {cancelledGames.map((game) => (
              <li key={game.id}>
                {game.title}, {formatKyivDateTime(game.startsAt)}: гравців {game.approvedCount}, заявок {game.pendingCount}
              </li>
            ))}
          </ul>
        </>
      )}
      {draftedGameCount > 0 && <p style={{ margin: '8px 0 0' }}>Ігор без заявок повернеться в чернетки: {draftedGameCount}.</p>}
      {withdrawnApplicationCount > 0 && <p style={{ margin: '8px 0 0' }}>Буде відкликано заявок на чужі ігри: {withdrawnApplicationCount}.</p>}
    </>
  );
}

export default function AdminUsersPage() {
  return (
    <AdminRouteShell requirement="ADMIN">
      <Suspense>
        <AdminUsers />
      </Suspense>
    </AdminRouteShell>
  );
}

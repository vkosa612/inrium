'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { formatKyivDateTime } from '@inrium/shared';
import AppointAdminDialog from '@/components/communities/AppointAdminDialog';
import CommunityFeed from '@/components/communities/CommunityFeed';
import CommunityPageForm from '@/components/communities/CommunityPageForm';
import ReasonDialog from '@/components/games/ReasonDialog';
import { buttonStyle, cardStyle, dangerButtonStyle, ErrorNote, ListPlaceholder, Pager, PanelPage } from '@/components/Panel';
import { useAuth } from '@/context/AuthContext';
import { usePagedList } from '@/hooks/usePagedList';
import {
  apiDecideMember, apiGetCommunityMembers, apiGetManagedCommunity, apiSetCommunityAdmin, apiUntagCommunity, apiUpdateCommunityPage,
  type CommunityMemberRow, type ManagedCommunity,
} from '@/lib/api';
import { loadCommunityFeed, type FeedEntry, type FeedKind, type FeedPage } from '@/lib/community-feed';
import { formatApiError } from '@/lib/formatApiError';

const TABS = [['requests', 'Заявки'], ['members', 'Учасники'], ['items', 'Ігри та статті'], ['page', 'Сторінка']] as const;
type Tab = (typeof TABS)[number][0];

export default function ManageCommunityPage() {
  const { id } = useParams<{ id: string }>();
  const [community, setCommunity] = useState<ManagedCommunity | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('requests');

  const load = useCallback(async () => {
    try {
      setCommunity(await apiGetManagedCommunity(id));
      setError('');
    } catch (err) {
      setError(formatApiError(err));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PanelPage
      title={community?.name ?? 'Спільнота'}
      parent={{ label: 'Мої спільноти', href: '/my/communities' }}
      action={community?.isPublished && <Link href={`/communities/${community.slug}`} style={buttonStyle}>Сторінка на сайті</Link>}
    >
      <ErrorNote>{error}</ErrorNote>
      {!community && !error && <ListPlaceholder loading empty="" />}
      {community && (
        <>
          <p style={{ margin: '-12px 0 20px', fontSize: 14, color: 'var(--text-muted)' }}>
            Учасників: {community.memberCount}{!community.isPublished && ' · приховано з сайту'}
          </p>
          <div role="group" aria-label="Розділ" style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
            {TABS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() => setTab(key)}
                style={{ ...buttonStyle, ...(tab === key && { border: '1px solid var(--accent-text)', color: 'var(--accent-text)' }) }}
              >
                {label}{key === 'requests' && community.pendingCount > 0 && ` (${community.pendingCount})`}
              </button>
            ))}
          </div>
          {(tab === 'requests' || tab === 'members') && (
            <People key={tab} communityId={id} status={tab === 'requests' ? 'PENDING' : 'MEMBER'} onChange={load} />
          )}
          {tab === 'items' && (community.isPublished
            ? <Items communityId={id} slug={community.slug} />
            : <ListPlaceholder loading={false} empty="Поки спільноту приховано, її матеріали тут не показуються." />)}
          {tab === 'page' && (
            <CommunityPageForm
              initial={community}
              submitLabel="Зберегти"
              onSubmit={async (payload) => {
                await apiUpdateCommunityPage(id, payload);
                await load();
              }}
            >
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>Назву й адресу змінює адміністратор сайту.</p>
            </CommunityPageForm>
          )}
        </>
      )}
    </PanelPage>
  );
}

type PeopleDialog =
  | { kind: 'reject' | 'remove'; row: CommunityMemberRow }
  | { kind: 'revoke'; row: CommunityMemberRow }
  | { kind: 'appoint' };

function People({ communityId, status, onChange }: { communityId: string; status: 'PENDING' | 'MEMBER'; onChange: () => Promise<void> }) {
  const { user } = useAuth();
  const isSiteAdmin = user?.role === 'ADMIN';
  const fetchPeople = useCallback(
    ({ page }: { page: number }) => apiGetCommunityMembers(communityId, { status, page }),
    [communityId, status],
  );
  const list = usePagedList<CommunityMemberRow, { page: number }>(fetchPeople, { page: 1 });
  const [savingId, setSavingId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<PeopleDialog | null>(null);
  const closeDialog = useCallback(() => setDialog(null), []);
  const waiting = status === 'PENDING';

  async function refresh() {
    list.reload();
    await onChange();
  }

  async function run(row: CommunityMemberRow, action: () => Promise<void>) {
    setSavingId(row.user.id);
    try {
      await action();
      await refresh();
    } catch (err) {
      list.setError(`${row.user.displayName}: ${formatApiError(err)}`);
    } finally {
      setSavingId(null);
    }
  }

  return (
    <>
      {dialog?.kind === 'appoint' && <AppointAdminDialog communityId={communityId} onDone={refresh} onClose={closeDialog} />}
      {(dialog?.kind === 'reject' || dialog?.kind === 'remove') && (
        <ReasonDialog
          title={dialog.kind === 'reject' ? 'Відхилити заявку?' : 'Виключити зі спільноти?'}
          confirmLabel={dialog.kind === 'reject' ? 'Відхилити' : 'Виключити'}
          reasonHint="Людина побачить причину у сповіщенні."
          onConfirm={async (reason) => {
            await apiDecideMember(communityId, dialog.row.user.id, dialog.kind, reason || undefined);
            await refresh();
          }}
          onClose={closeDialog}
        >
          {dialog.row.user.displayName}{' '}
          {dialog.kind === 'reject' ? 'зможе подати заявку ще раз.' : 'не зможе ставити тег спільноти. Уже позначені ігри та статті лишаться.'}
        </ReasonDialog>
      )}
      {dialog?.kind === 'revoke' && (
        <ReasonDialog
          title="Забрати право адміна спільноти?"
          reason="none"
          confirmLabel="Забрати"
          onConfirm={async () => {
            await apiSetCommunityAdmin(communityId, dialog.row.user.id, false);
            await refresh();
          }}
          onClose={closeDialog}
        >
          {dialog.row.user.displayName} лишиться учасником. Якщо інших адмінів немає, спільнота перестане приймати заявки.
        </ReasonDialog>
      )}

      {isSiteAdmin && !waiting && (
        <button type="button" onClick={() => setDialog({ kind: 'appoint' })} style={{ ...buttonStyle, marginBottom: 16 }}>
          Призначити адміна
        </button>
      )}
      <ErrorNote>{list.error}</ErrorNote>
      {list.items.length === 0 && !list.error && (
        <ListPlaceholder loading={list.loading} empty={waiting ? 'Нових заявок немає.' : 'У спільноті поки нікого немає.'} />
      )}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {list.items.map((row) => {
          const busy = savingId === row.user.id;
          return (
            <li key={row.user.id} style={{ ...cardStyle, padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <div style={{ minWidth: 0 }}>
                <Link href={`/users/${row.user.id}`} style={{ fontWeight: 700, color: 'var(--text)' }}>{row.user.displayName}</Link>
                {row.isAdmin && <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--accent-text)' }}>Адмін спільноти</span>}
                {waiting && <div style={{ marginTop: 4, fontSize: 12, color: 'var(--text-muted)' }}>{formatKyivDateTime(row.updatedAt)}</div>}
                {row.message && <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--text-dim)', whiteSpace: 'pre-wrap' }}>{row.message}</p>}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {waiting && (
                  <>
                    <button type="button" disabled={busy} onClick={() => void run(row, () => apiDecideMember(communityId, row.user.id, 'approve'))} style={{ ...buttonStyle, color: 'var(--success)' }}>
                      Прийняти
                    </button>
                    <button type="button" disabled={busy} onClick={() => setDialog({ kind: 'reject', row })} style={dangerButtonStyle}>Відхилити</button>
                  </>
                )}
                {!waiting && isSiteAdmin && (row.isAdmin ? (
                  <button type="button" disabled={busy} onClick={() => setDialog({ kind: 'revoke', row })} style={dangerButtonStyle}>Забрати право адміна</button>
                ) : (
                  <button type="button" disabled={busy} onClick={() => void run(row, () => apiSetCommunityAdmin(communityId, row.user.id, true))} style={buttonStyle}>
                    Зробити адміном
                  </button>
                ))}
                {!waiting && !row.isAdmin && (
                  <button type="button" disabled={busy} onClick={() => setDialog({ kind: 'remove', row })} style={dangerButtonStyle}>Виключити</button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Pager page={list.query.page} totalPages={list.totalPages} onPage={list.setPage} />
    </>
  );
}

const FEEDS: Array<[FeedKind, string]> = [['upcoming', 'Найближчі ігри'], ['past', 'Минулі ігри'], ['articles', 'Статті']];

function Items({ communityId, slug }: { communityId: string; slug: string }) {
  const [feeds, setFeeds] = useState<{ version: number; pages: FeedPage[] } | null>(null);
  const [error, setError] = useState('');
  const [untagging, setUntagging] = useState<{ entry: FeedEntry; kind: FeedKind } | null>(null);
  const closeDialog = useCallback(() => setUntagging(null), []);

  const load = useCallback(async () => {
    try {
      const pages = await Promise.all(FEEDS.map(([kind]) => loadCommunityFeed(slug, kind)));
      setFeeds((prev) => ({ version: (prev?.version ?? 0) + 1, pages }));
    } catch (err) {
      setError(formatApiError(err));
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!feeds) return error ? <ErrorNote>{error}</ErrorNote> : <ListPlaceholder loading empty="" />;
  const isEmpty = feeds.pages.every((page) => !page.total);
  return (
    <div style={{ marginTop: -20 }}>
      {untagging && (
        <ReasonDialog
          title={`Зняти тег з «${untagging.entry.title}»?`}
          confirmLabel="Зняти тег"
          reasonHint="Автор побачить причину у сповіщенні."
          onConfirm={async (reason) => {
            await apiUntagCommunity(communityId, untagging.kind === 'articles' ? 'articles' : 'games', untagging.entry.id, reason || undefined);
            await load();
          }}
          onClose={closeDialog}
        >
          Матеріал лишиться на сайті, але зникне зі сторінки спільноти.
        </ReasonDialog>
      )}
      <ErrorNote>{error}</ErrorNote>
      {isEmpty && <ListPlaceholder loading={false} empty="Ігор і статей з тегом спільноти поки немає." />}
      {FEEDS.map(([kind, title], i) => (
        <CommunityFeed
          key={`${kind}-${feeds.version}`}
          slug={slug}
          kind={kind}
          title={title}
          initial={feeds.pages[i]}
          action={(entry) => (
            <button type="button" onClick={() => setUntagging({ entry, kind })} style={dangerButtonStyle}>Зняти тег</button>
          )}
        />
      ))}
    </div>
  );
}

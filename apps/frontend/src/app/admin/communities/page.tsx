'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { formatKyivDateTime } from '@inrium/shared';
import AdminRouteShell from '@/components/admin/AdminRouteShell';
import CoverImage from '@/components/CoverImage';
import MarkdownContent from '@/components/MarkdownContent';
import ReasonDialog from '@/components/games/ReasonDialog';
import { buttonStyle, cardStyle, dangerButtonStyle, ErrorNote, ListPlaceholder, Pager, PanelPage } from '@/components/Panel';
import { useNotifications } from '@/context/NotificationsContext';
import { usePagedList } from '@/hooks/usePagedList';
import {
  apiApproveCommunity, apiDeleteCommunity, apiGetAdminCommunities, apiGetProposalQueue, apiReturnCommunity, resolveMediaUrl,
  type AdminCommunity, type WaitingProposal,
} from '@/lib/api';
import { coverFocusFromEntity } from '@/lib/cover-focus';
import { formatApiError } from '@/lib/formatApiError';
import { keepLineBreaks } from '@/lib/markdown-text';

function AdminCommunities() {
  const [items, setItems] = useState<AdminCommunity[] | null>(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<AdminCommunity | null>(null);
  const closeDialog = useCallback(() => setDeleting(null), []);

  const load = useCallback(async () => {
    try {
      setItems(await apiGetAdminCommunities());
      setError('');
    } catch (err) {
      setError(formatApiError(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PanelPage
      title="Спільноти"
      count={items?.length}
      parent={{ label: 'Адмін', href: '/admin' }}
      action={<Link href="/admin/communities/new" className="btn btn--primary">Створити спільноту</Link>}
    >
      {deleting && (
        <ReasonDialog
          title={`Видалити спільноту «${deleting.name}»?`}
          reason="none"
          confirmLabel="Видалити"
          onConfirm={async () => {
            await apiDeleteCommunity(deleting.id);
            await load();
          }}
          onClose={closeDialog}
        >
          Відновити її та список учасників ({deleting.memberCount}) буде неможливо. Ігри й статті лишаться на сайті без тега.
          Щоб лише сховати спільноту, зніміть позначку «Опубліковано» в редагуванні.
        </ReasonDialog>
      )}
      <Proposals onApproved={load} />
      <ErrorNote>{error}</ErrorNote>
      {!items?.length && !error && <ListPlaceholder loading={!items} empty="Спільнот поки немає." />}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {items?.map((c) => (
          <li key={c.id} style={{ ...cardStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 700 }}>{c.name}</div>
              <div style={{ marginTop: 4, fontSize: 13, color: 'var(--text-muted)' }}>
                /{c.slug} · {c.isPublished ? 'Опубліковано' : 'Приховано'} · Учасників: {c.memberCount}
                {c.pendingCount > 0 && ` · Заявок: ${c.pendingCount}`}
              </div>
              {c.adminCount === 0 && <div style={{ marginTop: 4, fontSize: 13, color: 'var(--accent-text)' }}>Без адміна: вступити не можна</div>}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Link href={`/my/communities/${c.id}`} style={buttonStyle}>Люди та матеріали</Link>
              <Link href={`/admin/communities/${c.id}/edit`} style={buttonStyle}>Редагувати</Link>
              <button type="button" onClick={() => setDeleting(c)} style={dangerButtonStyle}>Видалити</button>
            </div>
          </li>
        ))}
      </ul>
    </PanelPage>
  );
}

/** Спільноти від користувачів, які чекають рішення. */
function Proposals({ onApproved }: { onApproved: () => Promise<void> }) {
  const { refreshModeration } = useNotifications();
  const list = usePagedList<WaitingProposal, { page: number }>(apiGetProposalQueue, { page: 1 });
  const [savingId, setSavingId] = useState<string | null>(null);
  const [returning, setReturning] = useState<WaitingProposal | null>(null);
  const closeDialog = useCallback(() => setReturning(null), []);

  async function approve(proposal: WaitingProposal) {
    setSavingId(proposal.id);
    try {
      await apiApproveCommunity(proposal.id, proposal.updatedAt);
      await Promise.all([onApproved(), refreshModeration()]);
      list.reload();
    } catch (err) {
      list.setError(`${proposal.name}: ${formatApiError(err)}`);
    } finally {
      setSavingId(null);
    }
  }

  if (!list.total && !list.error) return null;
  return (
    <section style={{ marginBottom: 32 }}>
      <h2 style={{ fontSize: 17, fontWeight: 700, margin: '0 0 12px' }}>Нові заявки ({list.total ?? 0})</h2>
      {returning && (
        <ReasonDialog
          title={`Повернути «${returning.name}» на доопрацювання?`}
          reason="required"
          reasonHint="Автор побачить причину й зможе надіслати заявку знову."
          confirmLabel="Повернути"
          onConfirm={async (reason) => {
            await apiReturnCommunity(returning.id, reason);
            list.reload();
            await refreshModeration();
          }}
          onClose={closeDialog}
        >
          Спільнота не зʼявиться на сайті, доки ви її не схвалите.
        </ReasonDialog>
      )}
      <ErrorNote>{list.error}</ErrorNote>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {list.items.map((proposal) => {
          const cover = resolveMediaUrl(proposal.coverImageUrl);
          return (
            <article key={proposal.id} style={cardStyle}>
              <h3 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>{proposal.name}</h3>
              <p style={{ margin: '4px 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
                Адреса: /communities/{proposal.slug}
                {proposal.proposedBy && (
                  <> · Автор:{' '}<Link href={`/users/${proposal.proposedBy.id}`} style={{ color: 'var(--accent-text)' }}>{proposal.proposedBy.displayName}</Link></>
                )}
                {' '}· {formatKyivDateTime(proposal.updatedAt)}
              </p>
              {cover && <CoverImage src={cover} alt="" focus={coverFocusFromEntity(proposal)} aspectRatio={16 / 9} radius={8} style={{ maxWidth: 360, marginBottom: 12 }} />}
              <MarkdownContent content={keepLineBreaks(proposal.description)} />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" disabled={savingId === proposal.id} onClick={() => void approve(proposal)} style={{ ...buttonStyle, color: 'var(--success)' }}>
                  Схвалити й опублікувати
                </button>
                <button type="button" disabled={savingId === proposal.id} onClick={() => setReturning(proposal)} style={dangerButtonStyle}>
                  Повернути на доопрацювання
                </button>
              </div>
            </article>
          );
        })}
      </div>
      <Pager page={list.query.page} totalPages={list.totalPages} onPage={list.setPage} />
    </section>
  );
}

export default function AdminCommunitiesPage() {
  return (
    <AdminRouteShell requirement="ADMIN">
      <AdminCommunities />
    </AdminRouteShell>
  );
}

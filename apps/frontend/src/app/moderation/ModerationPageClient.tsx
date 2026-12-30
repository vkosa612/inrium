'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { formatKyivDateTime } from '@inrium/shared';
import CoverImage from '@/components/CoverImage';
import MarkdownContent from '@/components/MarkdownContent';
import {
  buttonStyle, cardStyle, dangerButtonStyle, ErrorNote, ListPlaceholder, Pager, PanelPage,
} from '@/components/Panel';
import { RemoveGameDialog } from '@/components/games/ManagedGames';
import ReasonDialog from '@/components/games/ReasonDialog';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationsContext';
import { usePagedList } from '@/hooks/usePagedList';
import { REPORT_REASON_LABEL } from '@/lib/admin-actions';
import {
  apiApproveGame, apiGetReports, apiGetReviewQueue, apiResolveReports, apiReturnGame, resolveMediaUrl,
  type ReportGroup, type ReviewGame,
} from '@/lib/api';
import { COVER_ASPECT_RATIO, coverFocusFromEntity } from '@/lib/cover-focus';
import { formatApiError } from '@/lib/formatApiError';

const fetchGames = ({ page }: { page: number }) => apiGetReviewQueue(page);
const fetchReports = ({ page }: { page: number }) => apiGetReports(page);
const approveStyle = { ...buttonStyle, background: '#10b981', border: '1px solid transparent', color: '#111' };
const actionsStyle = { display: 'flex', gap: 8, flexWrap: 'wrap' as const, marginTop: 14 };
const mutedStyle = { margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' };

export default function ModerationPageClient() {
  const { moderation } = useNotifications();
  const [tab, setTab] = useState<'games' | 'reports'>('games');
  const tabs = [['games', 'Ігри на перевірку'], ['reports', 'Скарги']] as const;
  return (
    <PanelPage title="Модерація">
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        {tabs.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} style={{
            ...buttonStyle, borderColor: tab === id ? 'var(--accent-text)' : 'var(--border)',
          }}>
            {label}{moderation ? ` (${moderation[id]})` : ''}
          </button>
        ))}
      </div>
      {tab === 'games' ? <GameQueue /> : <ReportQueue />}
    </PanelPage>
  );
}

/** Список справ: після рішення оновлює і його, і лічильник у меню. */
function useQueue<T>(fetchList: Parameters<typeof usePagedList<T, { page: number }>>[0]) {
  const list = usePagedList<T, { page: number }>(fetchList, { page: 1 });
  const { refreshModeration } = useNotifications();
  const [busy, setBusy] = useState(false);
  const { reload, setError } = list;

  const refresh = useCallback(() => {
    reload();
    void refreshModeration();
  }, [reload, refreshModeration]);

  async function decide(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      refresh();
    } catch (err) {
      setError(formatApiError(err, 'Не вдалося зберегти рішення'));
    } finally {
      setBusy(false);
    }
  }

  return { list, busy, refresh, decide };
}

function GameQueue() {
  const { list, busy, refresh, decide } = useQueue(fetchGames);
  const [dialog, setDialog] = useState<{ action: 'return' | 'remove'; game: ReviewGame } | null>(null);
  const closeDialog = useCallback(() => setDialog(null), []);

  return (
    <>
      {dialog?.action === 'return' && (
        <ReasonDialog
          title={`Повернути гру «${dialog.game.title}» майстру?`}
          reason="required"
          reasonHint="Причину побачить майстер."
          confirmLabel="Повернути"
          danger={false}
          onConfirm={async (reason) => {
            await apiReturnGame(dialog.game.id, reason);
            refresh();
          }}
          onClose={closeDialog}
        >
          Гра стане чернеткою. Майстер виправить її та надішле на перевірку знову.
        </ReasonDialog>
      )}
      {dialog?.action === 'remove' && <RemoveGameDialog game={dialog.game} onDone={refresh} onClose={closeDialog} />}

      <ErrorNote>{list.error}</ErrorNote>
      {list.items.length === 0 && !list.error && <ListPlaceholder loading={list.loading} empty="Усі ігри перевірено." />}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {list.items.map((game) => {
          const cover = resolveMediaUrl(game.coverImageUrl);
          return (
            <article key={game.id} style={cardStyle}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                {game.title}
                {game.changedAfterReview && (
                  <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 600, color: 'var(--accent-text)' }}>Змінено після перевірки</span>
                )}
              </h2>
              <p style={mutedStyle}>
                Майстер: <Link href={`/users/${game.master.id}`} style={{ color: 'var(--accent-text)' }}>{game.master.displayName}</Link>
                {`, провів ігор: ${game.conductedGames}`}
              </p>
              <p style={mutedStyle}>
                {formatKyivDateTime(game.startsAt)}
                {game.gameSystem && ` · ${game.gameSystem.title}`}
                {game.maxPlayers != null && ` · місць: ${game.maxPlayers}`}
              </p>
              {cover && (
                <div style={{ maxWidth: 360, marginTop: 12 }}>
                  <CoverImage src={cover} alt="Обкладинка" focus={coverFocusFromEntity(undefined)} aspectRatio={COVER_ASPECT_RATIO} radius={8} />
                </div>
              )}
              <div style={{ marginTop: 12 }}><MarkdownContent content={game.description} /></div>
              <div style={actionsStyle}>
                <button type="button" disabled={busy} onClick={() => void decide(() => apiApproveGame(game.id, game.updatedAt))} style={approveStyle}>
                  {game.reviewStatus === 'PENDING' ? 'Схвалити й опублікувати' : 'Зміни в порядку'}
                </button>
                {game.reviewStatus === 'PENDING' && (
                  <button type="button" disabled={busy} onClick={() => setDialog({ action: 'return', game })} style={buttonStyle}>
                    Повернути на доопрацювання
                  </button>
                )}
                <button type="button" disabled={busy} onClick={() => setDialog({ action: 'remove', game })} style={dangerButtonStyle}>
                  Прибрати з сайту
                </button>
              </div>
            </article>
          );
        })}
      </div>
      <Pager page={list.query.page} totalPages={list.totalPages} onPage={list.setPage} />
    </>
  );
}

function ReportQueue() {
  const { user } = useAuth();
  const { list, busy, refresh, decide } = useQueue(fetchReports);
  const [removing, setRemoving] = useState<{ id: string; title: string } | null>(null);
  const closeDialog = useCallback(() => setRemoving(null), []);
  const isAdmin = user?.role === 'ADMIN';

  return (
    <>
      {removing && <RemoveGameDialog game={removing} onDone={refresh} onClose={closeDialog} />}
      <ErrorNote>{list.error}</ErrorNote>
      {list.items.length === 0 && !list.error && <ListPlaceholder loading={list.loading} empty="Нових скарг немає." />}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {list.items.map((group) => {
          const { targetType, targetId, current, owner } = group;
          const isGame = targetType === 'GAME';
          return (
            <article key={`${targetType}-${targetId}`} style={cardStyle}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                {isGame ? 'Гра' : 'Користувач'}:{' '}
                {current?.isPublic ? <Link href={current.url} style={{ color: 'var(--text)' }}>{current.title}</Link> : reportTitle(group)}
              </h2>
              {isGame && owner && <p style={mutedStyle}>Майстер: {owner.displayName}</p>}
              {!current?.isPublic && <p style={mutedStyle}>На сайті цього вже не видно.</p>}
              {current?.text && <Quote label="Зараз на сайті" text={current.text} />}
              <ul style={{ listStyle: 'none', margin: '14px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {group.reports.map((report) => (
                  <li key={report.id} style={{ paddingLeft: 12, borderLeft: '2px solid var(--border)', fontSize: 14 }}>
                    <strong>{REPORT_REASON_LABEL[report.reason]}</strong>
                    {report.comment && <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{report.comment}</p>}
                    <p style={mutedStyle}>{report.reporter.displayName}, {formatKyivDateTime(report.createdAt)}</p>
                    {report.snapshot && (report.snapshot.title !== current?.title || report.snapshot.text !== current?.text) && (
                      <Quote label="На момент скарги" text={`${report.snapshot.title}\n${report.snapshot.text}`} />
                    )}
                  </li>
                ))}
              </ul>
              <div style={actionsStyle}>
                {isGame && current?.isPublic && (
                  <button type="button" disabled={busy} onClick={() => setRemoving({ id: targetId, title: current.title })} style={dangerButtonStyle}>
                    Прибрати гру з сайту
                  </button>
                )}
                {!isGame && isAdmin && owner?.status === 'ACTIVE' && (
                  <Link href={`/admin/users?search=${encodeURIComponent(owner.displayName)}`} style={dangerButtonStyle}>
                    Перейти до блокування
                  </Link>
                )}
                <button type="button" disabled={busy} onClick={() => void decide(() => apiResolveReports(targetType, targetId, true))} style={buttonStyle}>
                  Скарга слушна, закрити
                </button>
                <button type="button" disabled={busy} onClick={() => void decide(() => apiResolveReports(targetType, targetId, false))} style={buttonStyle}>
                  Відхилити скаргу
                </button>
              </div>
              {!isGame && !isAdmin && (
                <p style={{ ...mutedStyle, marginTop: 10 }}>
                  Блокує людей лише адміністратор. Якщо потрібне блокування, повідомте його й не закривайте скаргу.
                </p>
              )}
            </article>
          );
        })}
      </div>
      <Pager page={list.query.page} totalPages={list.totalPages} onPage={list.setPage} />
    </>
  );
}

function reportTitle({ current, reports }: ReportGroup): string {
  return current?.title ?? reports.at(-1)?.snapshot?.title ?? 'видалено';
}

/** Чужий текст показуємо як є, без розмітки. */
function Quote({ label, text }: { label: string; text: string }) {
  return (
    <details style={{ marginTop: 8, fontSize: 13 }}>
      <summary style={{ cursor: 'pointer', color: 'var(--text-muted)' }}>{label}</summary>
      <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', color: 'var(--text-dim)' }}>{text}</p>
    </details>
  );
}

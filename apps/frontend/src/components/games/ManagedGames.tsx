'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { formatKyivDateTime } from '@inrium/shared';
import { buttonStyle, cardStyle, dangerButtonStyle } from '@/components/Panel';
import VisitorTime from '@/components/VisitorTime';
import ReasonDialog from '@/components/games/ReasonDialog';
import { useAuth } from '@/context/AuthContext';
import { apiCancelGame, apiDeleteGame, apiRemoveGame, type MyGameItem } from '@/lib/api';
import { formatApiError } from '@/lib/formatApiError';
import { hasPublicPage, managedGameState } from '@/lib/game-labels';

interface Props {
  games: MyGameItem[];
  /** Усі ігри сайту: видно майстра, гру можна прибрати. */
  admin?: boolean;
  onChanged: () => Promise<void> | void;
  onError: (message: string) => void;
}

const TONE = {
  ok: { background: 'rgba(16,185,129,0.12)', color: 'var(--success)' },
  wait: { background: 'rgba(245,158,11,0.12)', color: 'var(--accent-text)' },
  bad: { background: 'rgba(239,68,68,0.1)', color: 'var(--danger)' },
};

/** Ігри з діями: для майстра на «Моїх іграх» і для адміна в адмінці. */
export default function ManagedGames({ games, admin = false, onChanged, onError }: Props) {
  const { user } = useAuth();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ action: 'cancel' | 'remove'; game: MyGameItem } | null>(null);
  const closeDialog = useCallback(() => setDialog(null), []);

  async function handleDelete({ id, title }: MyGameItem) {
    if (!confirm(`Видалити гру «${title}»? Заявок на неї немає, відновити гру буде неможливо.`)) return;
    setDeletingId(id);
    try {
      await apiDeleteGame(id);
      await onChanged();
    } catch (err) {
      onError(formatApiError(err, 'Не вдалося видалити гру'));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <>
      {dialog?.action === 'cancel' && (
        <ReasonDialog
          title={`Скасувати гру «${dialog.game.title}»?`}
          reasonHint="Причину побачать гравці у своїх заявках."
          confirmLabel="Скасувати гру"
          onConfirm={async (reason) => {
            await apiCancelGame(dialog.game.id, reason || undefined);
            await onChanged();
          }}
          onClose={closeDialog}
        >
          Схвалених гравців: <strong>{dialog.game.approvedCount}</strong>. Заявок без рішення:{' '}
          <strong>{dialog.game.pendingApplicationCount}</strong>, їх буде закрито. Знову відкрити гру не вийде.
        </ReasonDialog>
      )}
      {dialog?.action === 'remove' && (
        <RemoveGameDialog game={dialog.game} onDone={onChanged} onClose={closeDialog} />
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {games.map((game) => {
          const state = managedGameState(game);
          const closed = game.status === 'CANCELLED' || Boolean(game.removedAt);
          return (
            <article key={game.id} style={{
              ...cardStyle, display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', justifyContent: 'space-between',
            }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                  {hasPublicPage(game) ? (
                    <Link href={`/games/${game.slug}`} style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)', textDecoration: 'none' }}>
                      {game.title}
                    </Link>
                  ) : (
                    <span style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)' }}>{game.title}</span>
                  )}
                  <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 12, ...TONE[state.tone] }}>
                    {state.label}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                  {admin && `${game.master.displayName} · `}
                  {formatKyivDateTime(game.startsAt)}
                  {game.maxPlayers != null && ` · ${game.approvedCount}/${game.maxPlayers} гравців`}
                  {game.pendingApplicationCount > 0 && (
                    <span style={{ color: 'var(--accent-text)' }}> · {game.pendingApplicationCount} нових заявок</span>
                  )}
                  <VisitorTime value={game.startsAt} />
                </p>
                {state.note && (
                  <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--danger)' }}>Причина: {state.note}</p>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Link href={`/my/games/${game.id}/applications`} style={buttonStyle}>Заявки ({game.applicationCount})</Link>
                {!closed && <Link href={`/my/games/${game.id}/edit`} style={buttonStyle}>Редагувати</Link>}
                {game.applicationCount === 0 && !game.removedAt ? (
                  <button type="button" disabled={deletingId === game.id} onClick={() => void handleDelete(game)} style={dangerButtonStyle}>
                    {deletingId === game.id ? '…' : 'Видалити'}
                  </button>
                ) : !closed && game.status !== 'FINISHED' && (
                  <button type="button" onClick={() => setDialog({ action: 'cancel', game })} style={dangerButtonStyle}>
                    Скасувати гру
                  </button>
                )}
                {admin && hasPublicPage(game) && game.master.id !== user?.id && (
                  <button type="button" onClick={() => setDialog({ action: 'remove', game })} style={dangerButtonStyle}>
                    Прибрати з сайту
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

export function RemoveGameDialog({ game, onDone, onClose }: {
  game: { id: string; title: string };
  onDone: () => Promise<void> | void;
  onClose: () => void;
}) {
  return (
    <ReasonDialog
      title={`Прибрати гру «${game.title}» з сайту?`}
      reason="required"
      reasonHint="Причину побачить майстер."
      confirmLabel="Прибрати з сайту"
      onConfirm={async (reason) => {
        await apiRemoveGame(game.id, reason);
        await onDone();
      }}
      onClose={onClose}
    >
      Гра зникне з сайту назавжди. Якщо вона ще не відбулася, гравці отримають сповіщення про скасування.
    </ReasonDialog>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { formatKyivDateTime } from '@inrium/shared';
import { apiGetAccountDeletionPreview, type AccountDeletionPreview } from '@/lib/api';

/** Що саме станеться з іграми та заявками, якщо видалити акаунт зараз. */
export default function AccountDeletionWarning() {
  const [preview, setPreview] = useState<AccountDeletionPreview | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    apiGetAccountDeletionPreview().then(setPreview).catch(() => setFailed(true));
  }, []);

  if (failed) {
    return (
      <p role="alert" style={{ fontSize: 14, color: 'var(--danger)', marginBottom: 20 }}>
        Не вдалося перевірити ваші ігри. Якщо ви ведете майбутні ігри із заявками, їх буде скасовано.
      </p>
    );
  }
  if (!preview) return null;

  const { cancelledGames, deletedGameCount, withdrawnApplicationCount } = preview;
  if (cancelledGames.length === 0 && deletedGameCount === 0 && withdrawnApplicationCount === 0) return null;

  return (
    <div style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--text)', marginBottom: 20 }}>
      {cancelledGames.length > 0 && (
        <>
          <strong>Буде скасовано ігор: {cancelledGames.length}</strong>
          <ul style={{ margin: '6px 0 10px', paddingLeft: 20 }}>
            {cancelledGames.map((game) => (
              <li key={game.id}>
                {game.title} · {formatKyivDateTime(game.startsAt)} · схвалено гравців: {game.approvedCount}, без рішення: {game.pendingCount}
              </li>
            ))}
          </ul>
        </>
      )}
      {deletedGameCount > 0 && <div>Ігор без заявок буде видалено: {deletedGameCount}</div>}
      {withdrawnApplicationCount > 0 && <div>Ваших заявок на чужі ігри буде відкликано: {withdrawnApplicationCount}</div>}
    </div>
  );
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ErrorNote, ListPlaceholder, PanelPage } from '@/components/Panel';
import ManagedGames from '@/components/games/ManagedGames';
import { useAuth } from '@/context/AuthContext';
import { apiGetMyGames, type MyGameItem } from '@/lib/api';
import { formatApiError } from '@/lib/formatApiError';
import { canCreateGames } from '@/lib/navigation';

export default function MyGamesPageClient() {
  const { user } = useAuth();
  const mayCreate = !!user && canCreateGames(user.role);
  const [games, setGames] = useState<MyGameItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setGames(await apiGetMyGames());
      setError('');
    } catch (err) {
      setError(formatApiError(err, 'Не вдалося завантажити ігри'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PanelPage
      title="Мої ігри"
      action={mayCreate && (
        <Link href="/my/games/new" style={{
          padding: '10px 20px', borderRadius: 8, background: '#10b981', color: '#111',
          fontWeight: 700, fontSize: 14, textDecoration: 'none',
        }}>
          + Створити гру
        </Link>
      )}
    >
      <ErrorNote>{error}</ErrorNote>
      {games.length === 0 ? (
        !error && <ListPlaceholder loading={loading} empty={mayCreate ? 'У вас ще немає ігор. Створіть першу сесію для гравців.' : 'У вас немає ігор.'} />
      ) : (
        <ManagedGames games={games} onChanged={load} onError={setError} />
      )}
    </PanelPage>
  );
}

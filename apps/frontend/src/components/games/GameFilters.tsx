'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  gameFiltersToSearchParams,
  hasActiveGameFilters,
  readGameFilters,
  type GameFilterValues,
} from '@/lib/game-filters';

interface SystemOption {
  id: string;
  title: string;
}

interface Props {
  systems: SystemOption[];
  variant?: 'catalog' | 'home';
}

const selectStyle: React.CSSProperties = {
  background: 'var(--bg-card)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  color: 'var(--text)',
  fontSize: 13,
  padding: '8px 12px',
  outline: 'none',
  minWidth: 0,
  width: '100%',
};

export default function GameFilters({ systems, variant = 'catalog' }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = readGameFilters(searchParams);
  const pendingRef = useRef<GameFilterValues | null>(null);
  const [open, setOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState(filters.search ?? '');

  useEffect(() => {
    pendingRef.current = null;
    setSearchDraft(filters.search ?? '');
  }, [searchParams, filters.search]);

  function apply(next: GameFilterValues) {
    const params = gameFiltersToSearchParams(next);
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  function update(patch: Partial<GameFilterValues>) {
    const next = { ...(pendingRef.current ?? filters), ...patch, page: undefined };
    pendingRef.current = next;
    apply(next);
  }

  const active = hasActiveGameFilters(filters);
  const compact = variant === 'home';

  return (
    <div className={`game-filters${compact ? ' game-filters--home' : ''}`}>
      {compact && (
        <button
          type="button"
          className="game-filters__toggle"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? 'Сховати фільтри' : 'Фільтри ігор'}
        </button>
      )}
      {!compact && (
        <button
          type="button"
          className="game-filters__toggle game-filters__toggle--mobile"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? 'Сховати фільтри' : 'Фільтри ігор'}
        </button>
      )}
      <div className={`game-filters__panel${open ? ' is-open' : ''}`}>
        {variant === 'catalog' && (
          <label className="game-filters__field">
            <span>Пошук</span>
            <input
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              onBlur={() => update({ search: searchDraft.trim() || undefined })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  update({ search: searchDraft.trim() || undefined });
                }
              }}
              placeholder="Назва або опис"
              style={selectStyle}
            />
          </label>
        )}
        <label className="game-filters__field">
          <span>Ігрова система</span>
          <select
            aria-label="Ігрова система"
            value={filters.gameSystemId ?? ''}
            onChange={(e) => update({ gameSystemId: e.target.value || undefined })}
            style={selectStyle}
          >
            <option value="">Усі системи</option>
            {systems.map((system) => (
              <option key={system.id} value={system.id}>{system.title}</option>
            ))}
          </select>
        </label>
        {variant === 'catalog' ? (
          <label className="game-filters__field">
            <span>Заповненість</span>
            <select
              aria-label="Заповненість"
              value={filters.occupancy ?? ''}
              onChange={(e) => update({ occupancy: e.target.value || undefined })}
              style={selectStyle}
            >
              <option value="">Усі ігри</option>
              <option value="available">Є вільні місця</option>
              <option value="almost_full">Майже заповнені</option>
              <option value="closed">Набір закрито</option>
            </select>
          </label>
        ) : (
          <label className="game-filters__check">
            <input
              type="checkbox"
              checked={filters.occupancy === 'available'}
              onChange={(e) => update({ occupancy: e.target.checked ? 'available' : undefined })}
            />
            Тільки з вільними місцями
          </label>
        )}
        <label className="game-filters__field">
          <span>Вартість</span>
          <select
            aria-label="Вартість"
            value={filters.isPaid ?? ''}
            onChange={(e) => update({ isPaid: e.target.value || undefined })}
            style={selectStyle}
          >
            <option value="">Усі</option>
            <option value="false">Безкоштовні</option>
            <option value="true">Платні</option>
          </select>
        </label>
        {variant === 'catalog' ? (
          <label className="game-filters__field">
            <span>Для новачків</span>
            <select
              aria-label="Для новачків"
              value={filters.beginnerFriendly ?? ''}
              onChange={(e) => update({ beginnerFriendly: e.target.value || undefined })}
              style={selectStyle}
            >
              <option value="">Усі</option>
              <option value="true">Для новачків</option>
              <option value="false">Не позначені як для новачків</option>
            </select>
          </label>
        ) : (
          <label className="game-filters__check">
            <input
              type="checkbox"
              checked={filters.beginnerFriendly === 'true'}
              onChange={(e) => update({ beginnerFriendly: e.target.checked ? 'true' : undefined })}
            />
            Для новачків
          </label>
        )}
        {active && (
          <button type="button" className="game-filters__reset" onClick={() => apply({})}>
            Скинути фільтри
          </button>
        )}
      </div>
    </div>
  );
}

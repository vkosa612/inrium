'use client';

import { useState } from 'react';
import FormDialog from '@/components/FormDialog';
import { buttonStyle, fieldStyle } from '@/components/Panel';
import { apiGetAdminUsers, apiSetCommunityAdmin, type AdminUser } from '@/lib/api';
import { formatApiError } from '@/lib/formatApiError';

interface Props {
  communityId: string;
  onDone: () => Promise<void>;
  onClose: () => void;
}

/** Адмін сайту знаходить людину за ім'ям чи поштою; учасником спільноти вона бути не мусить. */
export default function AppointAdminDialog({ communityId, onDone, onClose }: Props) {
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<AdminUser[] | null>(null);
  const [chosen, setChosen] = useState('');
  const [error, setError] = useState('');

  async function find() {
    if (!search.trim()) return;
    setChosen('');
    setError('');
    try {
      setFound((await apiGetAdminUsers({ search: search.trim(), status: 'ACTIVE', limit: 10 })).items);
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  return (
    <FormDialog
      title="Призначити адміна спільноти"
      confirmLabel="Призначити"
      danger={false}
      ready={!!chosen}
      onSubmit={async () => {
        await apiSetCommunityAdmin(communityId, chosen, true);
        await onDone();
      }}
      onClose={onClose}
    >
      <p style={{ margin: '0 0 12px', fontSize: 14, lineHeight: 1.6, color: 'var(--text-dim)' }}>
        Адмін спільноти приймає та виключає людей, змінює опис і обкладинку, знімає тег з матеріалів. Доступу до адмінки сайту він не отримує.
      </p>
      <div style={{ display: 'flex', gap: 8 }}>
        <input
          type="search"
          aria-label="Пошта або імʼя"
          placeholder="Пошта або імʼя"
          value={search}
          maxLength={100}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            void find();
          }}
          style={{ ...fieldStyle, flex: 1, minWidth: 0 }}
        />
        <button type="button" onClick={() => void find()} style={buttonStyle}>Знайти</button>
      </div>
      {error && <p role="alert" style={{ fontSize: 13, color: 'var(--danger)' }}>{error}</p>}
      {found && !found.length && <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Нікого не знайдено.</p>}
      <div style={{ margin: '12px 0', display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 220, overflowY: 'auto' }}>
        {found?.map((person) => (
          <label key={person.id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, overflowWrap: 'anywhere' }}>
            <input type="radio" name="community-admin" checked={chosen === person.id} onChange={() => setChosen(person.id)} />
            <span>{person.displayName} <span style={{ color: 'var(--text-muted)' }}>({person.email})</span></span>
          </label>
        ))}
      </div>
    </FormDialog>
  );
}

'use client';

import { useEffect, useId, useState, type CSSProperties } from 'react';
import { apiGetMyCommunities } from '@/lib/api';

interface Option {
  id: string;
  name: string;
}

interface Props {
  value: string;
  onChange: (id: string) => void;
  /** Поточний тег: лишається у списку, навіть якщо людина вже вийшла зі спільноти. */
  current?: Option | null;
  /** У чужому матеріалі тег можна лише залишити або зняти. */
  isOwn: boolean;
  labelStyle: CSSProperties;
  inputStyle: CSSProperties;
}

/** Вибір спільноти для гри чи статті. Хто не має жодної, поля не бачить. */
export default function CommunitySelect({ value, onChange, current, isOwn, labelStyle, inputStyle }: Props) {
  const id = useId();
  const [mine, setMine] = useState<Option[]>([]);

  useEffect(() => {
    if (!isOwn) return;
    let active = true;
    apiGetMyCommunities()
      .then(({ memberships }) => {
        if (!active) return;
        setMine(memberships.filter((m) => m.status === 'MEMBER' && m.community.isPublished).map((m) => m.community));
      })
      .catch(() => { /* поле необов'язкове; наявний тег не губиться */ });
    return () => {
      active = false;
    };
  }, [isOwn]);

  const options = current && !mine.some((c) => c.id === current.id) ? [current, ...mine] : mine;
  if (!options.length) return null;

  return (
    <div>
      <label htmlFor={id} style={labelStyle}>Спільнота</label>
      <select id={id} style={inputStyle} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">— без спільноти —</option>
        {options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </div>
  );
}

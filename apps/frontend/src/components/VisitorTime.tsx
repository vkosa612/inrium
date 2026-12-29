'use client';

import { useEffect, useState } from 'react';
import { formatVisitorTime } from '@inrium/shared';

/**
 * «У вас: 18:00» — той самий момент за годинником відвідувача, якщо він не збігається з київським.
 * Рахується лише в браузері після завантаження: готова сторінка з кешу спільна для всіх поясів.
 */
export default function VisitorTime({ value }: { value: string | null }) {
  const [time, setTime] = useState<string | null>(null);

  useEffect(() => setTime(formatVisitorTime(value)), [value]);

  if (!time) return null;
  return <span style={{ display: 'block', marginTop: 4, fontSize: 13, color: 'var(--text-muted)' }}>У вас: {time}</span>;
}

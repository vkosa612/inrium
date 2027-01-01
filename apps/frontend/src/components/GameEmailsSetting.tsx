'use client';

import { useEffect, useRef, useState } from 'react';
import { apiSetGameEmails } from '@/lib/api';
import { formatApiError } from '@/lib/formatApiError';

/** Сюди веде посилання «Вимкнути листи про ігри» з листа, тож зміна зберігається одразу. */
export default function GameEmailsSetting({ enabled }: { enabled: boolean }) {
  const sectionRef = useRef<HTMLElement>(null);
  const [checked, setChecked] = useState(enabled);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Профіль домальовується після запиту, тому браузер сам до якоря не прокрутить.
  useEffect(() => {
    if (window.location.hash === '#game-emails') sectionRef.current?.scrollIntoView();
  }, []);

  async function toggle(next: boolean) {
    setSaving(true);
    setMessage('');
    setError('');
    try {
      await apiSetGameEmails(next);
      setChecked(next);
      setMessage(next ? 'Листи увімкнено' : 'Листи вимкнено');
    } catch (err) {
      setError(formatApiError(err, 'Не вдалося зберегти налаштування'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      ref={sectionRef}
      id="game-emails"
      style={{
        background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16,
        padding: '24px 28px', marginBottom: 20, scrollMarginTop: 90,
      }}
    >
      <label style={{ display: 'flex', alignItems: 'flex-start', gap: 12, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={checked}
          disabled={saving}
          onChange={(e) => void toggle(e.target.checked)}
          style={{ width: 20, height: 20, marginTop: 2, flexShrink: 0 }}
        />
        <span>
          <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>Листи про ігри та заявки</span>
          <span style={{ display: 'block', marginTop: 4, fontSize: 13, color: 'var(--text-muted)' }}>
            Нові заявки, рішення майстра, перенесення й скасування. Сповіщення на сайті приходять завжди.
          </span>
        </span>
      </label>
      {message && <p role="status" style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--success)' }}>{message}</p>}
      {error && <p role="alert" style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--danger)' }}>{error}</p>}
    </section>
  );
}

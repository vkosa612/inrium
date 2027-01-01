'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { formatApiError } from '@/lib/formatApiError';

interface Props {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  /** Незворотні дії червоні, решта звичайні. */
  danger?: boolean;
  /** Поки false, підтвердити не можна: наслідки ще не завантажено. */
  ready?: boolean;
  /** Якщо дія не вдалася, вікно лишається відкритим і показує помилку. */
  onSubmit: () => Promise<void>;
  onClose: () => void;
}

/** Модальне вікно з формою: Escape закриває, фокус починається з першого поля. */
export default function FormDialog({ title, children, confirmLabel, danger = true, ready = true, onSubmit, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('textarea, select, input, button')?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit();
      onClose();
    } catch (err) {
      setError(formatApiError(err, 'Не вдалося виконати дію'));
      setBusy(false);
    }
  }

  const accent = danger
    ? { border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.12)', color: 'var(--danger)' }
    : { border: '1px solid transparent', background: '#10b981', color: '#111' };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,0.72)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
      }}
    >
      <form
        ref={formRef}
        onSubmit={(e) => void handleSubmit(e)}
        style={{
          width: 'min(480px, 100%)', maxHeight: '100%', overflowY: 'auto', padding: 24, overflowWrap: 'anywhere',
          background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16,
        }}
      >
        <h2 style={{ fontSize: 18, fontWeight: 800, margin: '0 0 10px' }}>{title}</h2>
        {children}
        {error && <p role="alert" style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--danger)' }}>{error}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
          <button type="button" onClick={onClose} disabled={busy} style={{
            padding: '10px 18px', borderRadius: 8, border: '1px solid var(--border)', background: 'transparent',
            color: 'var(--text)', fontSize: 14, cursor: 'pointer',
          }}>
            Назад
          </button>
          <button type="submit" disabled={busy || !ready} style={{
            ...accent, padding: '10px 18px', borderRadius: 8, fontSize: 14, fontWeight: 700,
            cursor: busy ? 'wait' : ready ? 'pointer' : 'not-allowed', opacity: ready ? 1 : 0.5,
          }}>
            {busy ? 'Зачекайте…' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Багаторядкове поле у вікні. */
export function DialogTextarea({ label, value, onChange, required, minLength, maxLength }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  minLength?: number;
  maxLength: number;
}) {
  return (
    <label style={{ display: 'block', fontSize: 13, color: 'var(--text-dim)' }}>
      {label}
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        minLength={minLength}
        maxLength={maxLength}
        rows={3}
        style={{
          display: 'block', width: '100%', marginTop: 6, padding: '10px 12px', borderRadius: 8, boxSizing: 'border-box',
          border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 14, resize: 'vertical',
        }}
      />
    </label>
  );
}

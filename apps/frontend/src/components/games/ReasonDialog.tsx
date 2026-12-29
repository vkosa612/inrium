'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatApiError } from '@/lib/formatApiError';

interface Props {
  title: string;
  /** Наслідки дії: хто і що втратить. */
  children: ReactNode;
  reasonHint: string;
  confirmLabel: string;
  /** Якщо дія не вдалася, вікно лишається відкритим і показує помилку. */
  onConfirm: (reason: string | undefined) => Promise<void>;
  onClose: () => void;
}

const REASON_MAX_LENGTH = 500;

/** Підтвердження незворотної дії з необов'язковою причиною, яку побачить гравець. */
export default function ReasonDialog({ title, children, reasonHint, confirmLabel, onConfirm, onClose }: Props) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    reasonRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onConfirm(reason.trim() || undefined);
      onClose();
    } catch (err) {
      setError(formatApiError(err, 'Не вдалося виконати дію'));
      setBusy(false);
    }
  }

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
        onSubmit={(e) => void handleSubmit(e)}
        style={{
          width: 'min(480px, 100%)', maxHeight: '100%', overflowY: 'auto', padding: 24,
          background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16,
        }}
      >
        <h2 style={{ fontSize: 18, fontWeight: 800, margin: '0 0 10px' }}>{title}</h2>
        <div style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--text-dim)', marginBottom: 16 }}>{children}</div>
        <label style={{ display: 'block', fontSize: 13, color: 'var(--text-dim)' }}>
          Причина (необов&apos;язково)
          <textarea
            ref={reasonRef}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={REASON_MAX_LENGTH}
            rows={3}
            style={{
              display: 'block', width: '100%', marginTop: 6, padding: '10px 12px', borderRadius: 8, boxSizing: 'border-box',
              border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 14, resize: 'vertical',
            }}
          />
        </label>
        <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>{reasonHint}</p>
        {error && <p role="alert" style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--danger)' }}>{error}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
          <button type="button" onClick={onClose} disabled={busy} style={{
            padding: '10px 18px', borderRadius: 8, border: '1px solid var(--border)', background: 'transparent',
            color: 'var(--text)', fontSize: 14, cursor: 'pointer',
          }}>
            Назад
          </button>
          <button type="submit" disabled={busy} style={{
            padding: '10px 18px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.12)',
            color: 'var(--danger)', fontSize: 14, fontWeight: 700, cursor: busy ? 'wait' : 'pointer',
          }}>
            {busy ? 'Зачекайте…' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

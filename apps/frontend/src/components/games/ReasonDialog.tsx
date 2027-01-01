'use client';

import { useState, type ReactNode } from 'react';
import FormDialog, { DialogTextarea } from '@/components/FormDialog';

interface Props {
  title: string;
  /** Наслідки дії: хто і що втратить. */
  children: ReactNode;
  /** none — лише підтвердження, без поля причини. */
  reason?: 'optional' | 'required' | 'none';
  reasonHint?: string;
  confirmLabel: string;
  danger?: boolean;
  ready?: boolean;
  /** Якщо дія не вдалася, вікно лишається відкритим і показує помилку. */
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}

const REASON_MIN_LENGTH = 3;
const REASON_MAX_LENGTH = 500;

/** Підтвердження дії з причиною, яку побачить інша людина. */
export default function ReasonDialog({ children, reason: mode = 'optional', reasonHint, onConfirm, ...dialog }: Props) {
  const [reason, setReason] = useState('');
  const required = mode === 'required';

  return (
    <FormDialog
      {...dialog}
      onSubmit={async () => {
        const text = reason.trim();
        // Браузер рахує пробіли як текст, тому перевіряємо ще раз.
        if (required && text.length < REASON_MIN_LENGTH) throw new Error('Вкажіть причину');
        await onConfirm(text);
      }}
    >
      <div style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--text-dim)', marginBottom: 16 }}>{children}</div>
      {mode !== 'none' && (
        <DialogTextarea
          label={required ? 'Причина' : 'Причина (необов\'язково)'}
          value={reason}
          onChange={setReason}
          required={required}
          minLength={required ? REASON_MIN_LENGTH : undefined}
          maxLength={REASON_MAX_LENGTH}
        />
      )}
      {reasonHint && <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>{reasonHint}</p>}
    </FormDialog>
  );
}

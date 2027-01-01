'use client';

import { useCallback, useState } from 'react';
import FormDialog, { DialogTextarea } from '@/components/FormDialog';
import { useAuth } from '@/context/AuthContext';
import { apiCreateReport, type ReportReason, type ReportTarget } from '@/lib/api';
import { REPORT_REASON_LABEL } from '@/lib/admin-actions';

interface Props {
  targetType: ReportTarget;
  targetId: string;
  /** На себе та на власну гру поскаржитися не можна. */
  ownerId: string;
}

const COMMENT_MAX_LENGTH = 1000;

export default function ReportButton({ targetType, targetId, ownerId }: Props) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [reason, setReason] = useState<ReportReason>('SPAM');
  const [comment, setComment] = useState('');
  const close = useCallback(() => setOpen(false), []);

  if (!user || user.id === ownerId) return null;
  if (sent) {
    return (
      <p role="status" style={{ fontSize: 13, color: 'var(--success)', margin: 0 }}>
        Дякуємо, скаргу надіслано. Її розгляне модератор.
      </p>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} style={{
        padding: 0, border: 'none', background: 'none', color: 'var(--text-muted)', fontSize: 13,
        textDecoration: 'underline', cursor: 'pointer',
      }}>
        Поскаржитися
      </button>
      {open && (
        <FormDialog
          title={targetType === 'GAME' ? 'Поскаржитися на гру' : 'Поскаржитися на користувача'}
          confirmLabel="Надіслати скаргу"
          onSubmit={async () => {
            const text = comment.trim();
            if (reason === 'OTHER' && !text) throw new Error('Опишіть, що сталося');
            await apiCreateReport({ targetType, targetId, reason, comment: text || undefined });
            setSent(true);
          }}
          onClose={close}
        >
          <label style={{ display: 'block', fontSize: 13, color: 'var(--text-dim)', marginBottom: 14 }}>
            Що не так
            <select value={reason} onChange={(e) => setReason(e.target.value as ReportReason)} style={{
              display: 'block', width: '100%', marginTop: 6, padding: '10px 12px', borderRadius: 8,
              border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: 14,
            }}>
              {Object.entries(REPORT_REASON_LABEL).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <DialogTextarea
            label={reason === 'OTHER' ? 'Опишіть, що сталося' : 'Подробиці (необов\'язково)'}
            value={comment}
            onChange={setComment}
            required={reason === 'OTHER'}
            maxLength={COMMENT_MAX_LENGTH}
          />
          <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
            Ваше імʼя бачитимуть лише модератори.
          </p>
        </FormDialog>
      )}
    </>
  );
}

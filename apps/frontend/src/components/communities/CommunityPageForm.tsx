'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import ImageUpload from '@/components/ImageUpload';
import MarkdownEditor from '@/components/MarkdownEditor';
import { ErrorNote, fieldStyle } from '@/components/Panel';
import { apiUploadCommunityCover, type Community, type CommunityPagePayload } from '@/lib/api';
import { coverFocusFromEntity, coverFocusToPayload } from '@/lib/cover-focus';

export const DESCRIPTION_MAX = 5000;

type Editable = Pick<Community, 'id' | 'name' | 'description' | 'coverImageUrl' | 'coverPositionX' | 'coverPositionY' | 'coverScale'>;

interface Props {
  /** Порожньо для нової спільноти: обкладинку можна додати, коли заявка вже є. */
  initial?: Editable;
  withName?: boolean;
  submitLabel: string;
  children?: ReactNode;
  onSubmit: (payload: CommunityPagePayload, name: string) => Promise<void>;
}

/** Опис і обкладинка: спільна форма для керування спільнотою та для заявки на нову. */
export default function CommunityPageForm({ initial, withName = false, submitLabel, children, onSubmit }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [cover, setCover] = useState(initial?.coverImageUrl ?? '');
  const [focus, setFocus] = useState(() => coverFocusFromEntity(initial));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      await onSubmit(
        {
          description: description.trim(),
          // Новий файл сервер уже зберіг під час завантаження; тут лише кадр або «прибрати».
          ...(initial && !cover ? { coverImageUrl: '' as const } : initial && coverFocusToPayload(focus)),
        },
        name.trim(),
      );
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося зберегти');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 760 }}>
      {withName && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600, color: 'var(--text-dim)' }}>
          Назва *
          <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} style={{ ...fieldStyle, fontSize: 14 }} />
        </label>
      )}
      <div>
        <MarkdownEditor label="Опис *" value={description} onChange={setDescription} minHeight={200} />
        <p style={{ margin: '4px 0 0', fontSize: 12, color: description.length > DESCRIPTION_MAX ? 'var(--danger)' : 'var(--text-muted)' }}>
          {description.length} з {DESCRIPTION_MAX}
        </p>
      </div>
      {initial ? (
        <ImageUpload
          label="Обкладинка"
          value={cover}
          onChange={setCover}
          uploadFn={(file) => apiUploadCommunityCover(initial.id, file)}
          adjustable
          focus={focus}
          onFocusChange={setFocus}
          helperText="JPG, PNG, WebP"
        />
      ) : (
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>Обкладинку можна додати одразу після надсилання.</p>
      )}
      {children}
      <ErrorNote>{error}</ErrorNote>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <button type="submit" disabled={saving || description.length > DESCRIPTION_MAX} className="btn btn--primary">
          {saving ? 'Зберігаю…' : submitLabel}
        </button>
        {saved && <span role="status" style={{ fontSize: 14, color: 'var(--success)' }}>Збережено</span>}
      </div>
    </form>
  );
}

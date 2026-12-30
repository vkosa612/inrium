'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import MarkdownEditor from '@/components/MarkdownEditor';
import ImageUpload from '@/components/ImageUpload';
import {
  apiCreateGame,
  apiGetSystems,
  apiUpdateGame,
  apiUploadGameCover,
  type CreateGamePayload,
  type GameListItem,
  type GameStatus,
} from '@/lib/api';
import { GAME_STATUS_LABEL, slugifyTitle, toDatetimeLocalValue } from '@/lib/game-labels';
import { allowedStatusOptions } from '@/lib/game-lifecycle';
import { zonedLocalToIso } from '@/lib/datetime';
import { coverFocusFromEntity, coverFocusToPayload } from '@/lib/cover-focus';
import {
  GAME_CURRENCIES,
  GAME_PRICE_UNITS,
  minorToMajorInput,
  parseMajorToMinor,
  type GamePriceUnit,
} from '@/lib/game-display';

const CREATE_STATUS_OPTIONS: GameStatus[] = ['DRAFT', 'OPEN'];

const inputStyle = {
  width: '100%',
  background: 'var(--bg-card)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  color: 'var(--text)',
  fontSize: 14,
  padding: '10px 14px',
  outline: 'none',
  boxSizing: 'border-box' as const,
};

const labelStyle = {
  display: 'block' as const,
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--text-dim)',
  marginBottom: 6,
  textTransform: 'uppercase' as const,
  letterSpacing: '0.05em',
};

interface GameFormProps {
  initial?: GameListItem;
}

export default function GameForm({ initial }: GameFormProps) {
  const router = useRouter();
  const isEdit = !!initial;

  const [title, setTitle] = useState(initial?.title ?? '');
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(!!initial);
  const [description, setDescription] = useState(initial?.description ?? '');
  const [status, setStatus] = useState<GameStatus>((initial?.status as GameStatus) ?? 'DRAFT');
  const [maxPlayers, setMaxPlayers] = useState(initial?.maxPlayers?.toString() ?? '');
  const [timeZone, setTimeZone] = useState(initial?.timeZone ?? 'Europe/Kyiv');
  const [startsAt, setStartsAt] = useState(toDatetimeLocalValue(initial?.startsAt, initial?.timeZone));
  const [gameSystemId, setGameSystemId] = useState(initial?.gameSystem?.id ?? '');
  const [coverImageUrl, setCoverImageUrl] = useState(initial?.coverImageUrl ?? '');
  const [coverFocus, setCoverFocus] = useState(() => coverFocusFromEntity(initial));
  const [beginnerFriendly, setBeginnerFriendly] = useState(!!initial?.beginnerFriendly);
  const [isPaid, setIsPaid] = useState(!!initial?.isPaid);
  const [price, setPrice] = useState(minorToMajorInput(initial?.priceMinor));
  const [currency, setCurrency] = useState(initial?.currency ?? 'UAH');
  const [priceUnit, setPriceUnit] = useState<GamePriceUnit>(initial?.priceUnit ?? 'SESSION');
  const [systems, setSystems] = useState<Array<{ id: string; title: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiGetSystems({ limit: 100 })
      .then((r) => setSystems(r.items.map((s) => ({ id: s.id, title: s.title }))))
      .catch(() => { /* optional */ });
  }, []);

  useEffect(() => {
    if (!slugTouched && title) setSlug(slugifyTitle(title));
  }, [title, slugTouched]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');

    let priceMinor: number | undefined;
    if (isPaid) {
      const parsed = parseMajorToMinor(price);
      if (parsed == null) {
        setSaving(false);
        setError('Вкажіть коректну вартість без від’ємних значень');
        return;
      }
      priceMinor = parsed;
    }

    const payload: CreateGamePayload = {
      title: title.trim(),
      slug: slug.trim() || undefined,
      description: description.trim(),
      status,
      maxPlayers: maxPlayers ? parseInt(maxPlayers, 10) : undefined,
      startsAt: startsAt ? zonedLocalToIso(startsAt, timeZone) : undefined,
      timeZone,
      gameSystemId: gameSystemId || undefined,
      coverImageUrl: isEdit ? coverImageUrl.trim() : (coverImageUrl.trim() || undefined),
      beginnerFriendly,
      isPaid,
      ...(isPaid
        ? { priceMinor, currency, priceUnit }
        : { priceMinor: null, currency: null, priceUnit: null }),
      ...coverFocusToPayload(coverFocus),
    };
    try {
      if (isEdit && initial) {
        await apiUpdateGame(initial.id, payload);
        router.push('/my/games');
      } else {
        const created = await apiCreateGame(payload);
        router.push(`/my/games/${created.id}/edit`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося зберегти гру');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="game-form" onSubmit={(e) => void handleSubmit(e)}>
      <fieldset className="game-form__group">
        <legend>Основне</legend>
        <div>
          <label style={labelStyle} htmlFor="game-title">Назва *</label>
          <input id="game-title" style={inputStyle} value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} maxLength={200} />
        </div>
        <div>
          <label style={labelStyle} htmlFor="game-system">Ігрова система</label>
          <select id="game-system" style={inputStyle} value={gameSystemId} onChange={(e) => setGameSystemId(e.target.value)}>
            <option value="">— не обрано —</option>
            {systems.map((s) => (
              <option key={s.id} value={s.id}>{s.title}</option>
            ))}
          </select>
        </div>
        <div>
          <label style={labelStyle}>URL-ідентифікатор</label>
          <input
            style={inputStyle}
            value={slug}
            onChange={(e) => { setSlug(e.target.value); setSlugTouched(true); }}
            pattern="[a-z0-9-]+"
            placeholder="auto-from-title"
          />
        </div>
        <div>
          <label style={labelStyle}>Опис *</label>
          <MarkdownEditor value={description} onChange={setDescription} minHeight={200} />
        </div>
        {isEdit && initial ? (
          <ImageUpload
            label="Обкладинка гри"
            value={coverImageUrl}
            onChange={setCoverImageUrl}
            uploadFn={(file) => apiUploadGameCover(initial.id, file)}
            adjustable
            focus={coverFocus}
            onFocusChange={setCoverFocus}
            helperText="JPG, PNG, WebP"
          />
        ) : (
          <p className="game-form__hint">Обкладинку можна завантажити після створення гри.</p>
        )}
      </fieldset>

      <fieldset className="game-form__group">
        <legend>Набір гравців</legend>
        <div className="game-form__grid">
          <div>
          <label style={labelStyle} htmlFor="game-max-players">Макс. гравців</label>
          <input id="game-max-players" style={inputStyle} type="number" min={Math.max(1, initial?.approvedCount ?? 1)} max={100} value={maxPlayers} onChange={(e) => setMaxPlayers(e.target.value)} />
          </div>
          <div>
            <label style={labelStyle}>Дата і час</label>
            <input style={inputStyle} type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </div>
          <div>
            <label style={labelStyle} htmlFor="game-timezone">Часовий пояс події</label>
            <input id="game-timezone" style={inputStyle} value={timeZone} onChange={(e) => setTimeZone(e.target.value)} placeholder="Europe/Kyiv" />
          </div>
        </div>
        <label htmlFor="game-beginner" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', color: 'var(--text)' }}>
          <input
            id="game-beginner"
            type="checkbox"
            checked={beginnerFriendly}
            onChange={(e) => setBeginnerFriendly(e.target.checked)}
          />
          <span>
            Підходить для новачків
            <span className="game-form__hint" style={{ display: 'block' }}>
              Майстер готовий приймати гравців без досвіду в цій системі.
            </span>
          </span>
        </label>
      </fieldset>

      <fieldset className="game-form__group">
        <legend>Вартість</legend>
        <div className="game-form__grid">
          <label htmlFor="game-free" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input id="game-free" type="radio" name="isPaid" checked={!isPaid} onChange={() => setIsPaid(false)} />
            Безкоштовна
          </label>
          <label htmlFor="game-paid" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input id="game-paid" type="radio" name="isPaid" checked={isPaid} onChange={() => setIsPaid(true)} />
            Платна
          </label>
        </div>
        {isPaid && (
          <div className="game-form__grid">
            <div>
              <label style={labelStyle} htmlFor="game-price">Вартість *</label>
              <input
                id="game-price"
                style={inputStyle}
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                required
              />
            </div>
            <div>
              <label style={labelStyle} htmlFor="game-currency">Валюта</label>
              <select id="game-currency" style={inputStyle} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {GAME_CURRENCIES.map((code) => (
                  <option key={code} value={code}>{code}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={labelStyle} htmlFor="game-price-unit">Одиниця оплати</label>
              <select id="game-price-unit" style={inputStyle} value={priceUnit} onChange={(e) => setPriceUnit(e.target.value as GamePriceUnit)}>
                {GAME_PRICE_UNITS.map((unit) => (
                  <option key={unit.value} value={unit.value}>{unit.label}</option>
                ))}
              </select>
            </div>
          </div>
        )}
      </fieldset>

      <fieldset className="game-form__group">
        <legend>Публікація</legend>
        <div>
          <label style={labelStyle} htmlFor="game-status">Статус</label>
          <select id="game-status" style={inputStyle} value={status} onChange={(e) => setStatus(e.target.value as GameStatus)}>
            {(isEdit && initial
              ? allowedStatusOptions(initial.status as GameStatus, initial.allowedStatusTransitions)
              : CREATE_STATUS_OPTIONS
            ).map((value) => (
              <option key={value} value={value}>{GAME_STATUS_LABEL[value]}</option>
            ))}
          </select>
        </div>
      </fieldset>

      {error && (
        <div style={{ padding: '10px 14px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: 8, fontSize: 13, color: 'var(--danger)' }}>
          {error}
        </div>
      )}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <button type="submit" disabled={saving} style={{
          padding: '10px 22px', borderRadius: 8, border: 'none',
          background: saving ? 'var(--accent-solid-hover)' : 'var(--accent-solid)', color: 'var(--accent-on)',
          fontWeight: 700, fontSize: 14, cursor: saving ? 'wait' : 'pointer',
        }}>
          {saving ? 'Зберігаю…' : isEdit ? 'Зберегти зміни' : 'Створити гру'}
        </button>
        <button type="button" onClick={() => router.back()} style={{
          padding: '10px 22px', borderRadius: 8, border: '1px solid var(--border)',
          background: 'transparent', color: 'var(--text-dim)', fontSize: 14, cursor: 'pointer',
        }}>
          Скасувати
        </button>
      </div>
    </form>
  );
}

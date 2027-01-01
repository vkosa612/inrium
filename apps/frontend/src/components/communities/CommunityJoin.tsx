'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ReasonDialog from '@/components/games/ReasonDialog';
import { buttonStyle, cardStyle, ErrorNote, fieldStyle } from '@/components/Panel';
import { useAuth } from '@/context/AuthContext';
import { apiGetMembership, apiJoinCommunity, apiLeaveCommunity, type CommunityMembership } from '@/lib/api';
import { formatApiError } from '@/lib/formatApiError';

interface Props {
  communityId: string;
  slug: string;
  acceptsRequests: boolean;
}

/** Місце людини в спільноті. Запитує лише браузер: сама сторінка спільна для всіх і лежить у кеші. */
export default function CommunityJoin({ communityId, slug, acceptsRequests }: Props) {
  const { user, isLoading } = useAuth();
  const userId = user?.id;
  const router = useRouter();
  const [state, setState] = useState<{ userId: string; membership: CommunityMembership | null } | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    apiGetMembership(communityId)
      .then(({ membership }) => active && setState({ userId, membership }))
      .catch((err: unknown) => active && setError(formatApiError(err)));
    return () => {
      active = false;
    };
  }, [userId, communityId]);

  async function apply(action: () => Promise<{ membership: CommunityMembership | null }>) {
    const { membership } = await action();
    if (userId) setState({ userId, membership });
    setMessage('');
    // Лічильник учасників стоїть на готовій сторінці.
    router.refresh();
  }

  async function run(action: () => Promise<{ membership: CommunityMembership | null }>) {
    setBusy(true);
    setError('');
    try {
      await apply(action);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) return null;
  if (!user) {
    if (!acceptsRequests) return null;
    return (
      <Link href={`/login?next=${encodeURIComponent(`/communities/${slug}`)}`} className="btn btn--primary">
        Увійти, щоб приєднатися
      </Link>
    );
  }

  // Відповідь іншого акаунта після зміни користувача не показуємо.
  const known = state?.userId === userId;
  const membership = known ? state?.membership : null;
  const isMember = membership?.status === 'MEMBER';
  const manages = user.role === 'ADMIN' || (isMember && membership.isAdmin);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 12 }}>
      {leaving && (
        <ReasonDialog
          title="Вийти зі спільноти?"
          reason="none"
          confirmLabel="Вийти"
          onConfirm={() => apply(() => apiLeaveCommunity(communityId))}
          onClose={() => setLeaving(false)}
        >
          Ваші ігри та статті з тегом спільноти лишаться на її сторінці. Щоб повернутися, треба буде знову подати заявку.
          {membership?.isAdmin && ' Право адміна спільноти ви втратите.'}
        </ReasonDialog>
      )}
      <ErrorNote>{error}</ErrorNote>

      {isMember && (
        <div style={{ ...cardStyle, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', fontSize: 14 }}>
          <span style={{ color: 'var(--success)' }}>{membership.isAdmin ? 'Ви адмін спільноти' : 'Ви учасник спільноти'}</span>
          <button type="button" onClick={() => setLeaving(true)} style={buttonStyle}>Вийти</button>
        </div>
      )}
      {membership?.status === 'PENDING' && (
        <div style={{ ...cardStyle, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', fontSize: 14 }}>
          <span>Вашу заявку надіслано, чекайте на рішення.</span>
          <button type="button" disabled={busy} onClick={() => void run(() => apiLeaveCommunity(communityId))} style={buttonStyle}>
            Відкликати заявку
          </button>
        </div>
      )}
      {known && acceptsRequests && !isMember && membership?.status !== 'PENDING' && (
        <>
          <textarea
            aria-label="Повідомлення адміну спільноти"
            placeholder="Коротко про себе (необов'язково)"
            value={message}
            maxLength={500}
            rows={2}
            onChange={(e) => setMessage(e.target.value)}
            style={{ ...fieldStyle, width: '100%', maxWidth: 480, boxSizing: 'border-box', fontSize: 14, resize: 'vertical' }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => apiJoinCommunity(communityId, message.trim() || undefined))}
            className="btn btn--primary"
          >
            Приєднатися
          </button>
        </>
      )}
      {manages && <Link href={`/my/communities/${communityId}`} style={buttonStyle}>Керувати спільнотою</Link>}
    </div>
  );
}

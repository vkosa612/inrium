import type { Metadata } from 'next';
import { formatKyivDate } from '@inrium/shared';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import ReportButton from '@/components/ReportButton';
import { apiGetPublicUser, resolveMediaUrl } from '@/lib/api';
import { roleLabel } from '@/lib/labels';
import { orNotFound } from '@/lib/or-not-found';

// Готова сторінка створюється при першому відкритті й живе до зміни даних (або 60 с).
export const revalidate = 60;
export const generateStaticParams = () => [];

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  try {
    const user = await apiGetPublicUser(id);
    return { title: `${user.displayName} — INRIUM` };
  } catch {
    return { title: 'Профіль — INRIUM' };
  }
}

interface Props {
  params: Promise<{ id: string }>;
}

export default async function PublicUserPage({ params }: Props) {
  const { id } = await params;

  const user = await orNotFound(apiGetPublicUser(id));

  const avatarSrc = resolveMediaUrl(user.avatarUrl);

  return (
    <>
      <Header />
      <main style={{ maxWidth: 640, margin: '0 auto', padding: '48px 24px 80px' }}>
        <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start', marginBottom: 24 }}>
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #f7971f, #ffd200)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 28,
              fontWeight: 800,
              color: '#0c0c14',
              flexShrink: 0,
            }}
          >
            {avatarSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarSrc} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
            ) : (
              user.displayName.charAt(0).toUpperCase()
            )}
          </div>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 800, margin: '0 0 6px' }}>{user.displayName}</h1>
            <p style={{ margin: 0, color: 'var(--accent-text)', fontSize: 14 }}>{roleLabel(user.role)}</p>
          </div>
        </div>
        {user.bio && (
          <p style={{ fontSize: 15, lineHeight: 1.7, color: 'var(--text-dim)', margin: 0 }}>{user.bio}</p>
        )}
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 24 }}>
          На платформі з {formatKyivDate(user.createdAt, '2-digit')}
        </p>
        <div style={{ marginTop: 24 }}>
          <ReportButton targetType="USER" targetId={id} ownerId={id} />
        </div>
      </main>
      <Footer />
    </>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import StaticInfoPage from '@/components/StaticInfoPage';
import { CONTACTS } from '@/lib/site-config';

export const metadata: Metadata = {
  title: 'Реклама — INRIUM',
  description: 'Розміщення матеріалів та партнерство на INRIUM.',
};

export default function AdvertisePage() {
  return (
    <StaticInfoPage title="Реклама та партнерство">
      <p>
        INRIUM приймає партнерські матеріали про настільні RPG: нові системи, події та клуби.
        Усі публікації проходять модерацію редакцією.
      </p>
      <p style={{ marginTop: 16 }}>
        {CONTACTS.adsEmail ? (
          <>
            Для обговорення розміщення напишіть на{' '}
            <a href={`mailto:${CONTACTS.adsEmail}`} style={{ color: 'var(--accent-text)' }}>{CONTACTS.adsEmail}</a>{' '}
            або скористайтесь сторінкою{' '}
          </>
        ) : (
          <>Адреса для рекламних запитів ще не вказана. Скористайтесь сторінкою </>
        )}
        <Link href="/contacts" style={{ color: 'var(--accent-text)' }}>Контакти</Link>.
      </p>
    </StaticInfoPage>
  );
}

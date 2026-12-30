import type { Metadata } from 'next';
import ProtectedRouteShell from '@/components/ProtectedRouteShell';
import NotificationsPageClient from './NotificationsPageClient';

export const metadata: Metadata = {
  title: 'Сповіщення — INRIUM',
  robots: { index: false, follow: false },
};

export default function NotificationsPage() {
  return (
    <ProtectedRouteShell requirement="AUTH">
      <NotificationsPageClient />
    </ProtectedRouteShell>
  );
}

'use client';

import ProtectedRouteShell from '@/components/ProtectedRouteShell';
import NotificationsPageClient from './NotificationsPageClient';

export default function NotificationsPage() {
  return (
    <ProtectedRouteShell requirement="AUTH">
      <NotificationsPageClient />
    </ProtectedRouteShell>
  );
}

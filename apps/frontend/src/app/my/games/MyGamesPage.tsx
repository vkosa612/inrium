'use client';

import ProtectedRouteShell from '@/components/ProtectedRouteShell';
import MyGamesPageClient from './MyGamesPageClient';

export default function MyGamesPage() {
  return (
    <ProtectedRouteShell requirement="AUTH">
      <MyGamesPageClient />
    </ProtectedRouteShell>
  );
}

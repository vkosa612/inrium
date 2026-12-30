import type { Metadata } from 'next';
import ProtectedRouteShell from '@/components/ProtectedRouteShell';
import ModerationPageClient from './ModerationPageClient';

export const metadata: Metadata = {
  title: 'Модерація — INRIUM',
  robots: { index: false, follow: false },
};

export default function ModerationPage() {
  return (
    <ProtectedRouteShell requirement="MODERATOR">
      <ModerationPageClient />
    </ProtectedRouteShell>
  );
}

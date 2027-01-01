import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import ProtectedRouteShell from '@/components/ProtectedRouteShell';

export const metadata: Metadata = {
  title: 'Мої спільноти — INRIUM',
  robots: { index: false, follow: false },
};

export default function MyCommunitiesLayout({ children }: { children: ReactNode }) {
  return <ProtectedRouteShell requirement="AUTH">{children}</ProtectedRouteShell>;
}

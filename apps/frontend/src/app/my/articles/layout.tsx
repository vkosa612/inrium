import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import ProtectedRouteShell from '@/components/ProtectedRouteShell';

export const metadata: Metadata = {
  title: 'Мої статті — INRIUM',
  robots: { index: false, follow: false },
};

export default function MyArticlesLayout({ children }: { children: ReactNode }) {
  return <ProtectedRouteShell requirement="AUTHOR">{children}</ProtectedRouteShell>;
}

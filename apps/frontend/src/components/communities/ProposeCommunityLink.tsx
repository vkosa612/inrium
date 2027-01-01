'use client';

import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';

export default function ProposeCommunityLink() {
  const { user } = useAuth();
  if (!user) return null;
  return <Link href="/my/communities/new" className="btn btn--primary">Створити спільноту</Link>;
}

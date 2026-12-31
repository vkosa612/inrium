'use client';

import ProtectedRouteShell from '@/components/ProtectedRouteShell';
import MyGameEditPageClient from './MyGameEditPageClient';

interface Props {
  id: string;
}

function MyGameEditPageInner({ id }: Props) {
  return (
    <ProtectedRouteShell requirement="AUTH">
      <MyGameEditPageClient id={id} />
    </ProtectedRouteShell>
  );
}

export default MyGameEditPageInner;

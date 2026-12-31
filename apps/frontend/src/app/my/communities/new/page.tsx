'use client';

import { useRouter } from 'next/navigation';
import CommunityPageForm from '@/components/communities/CommunityPageForm';
import { PanelPage } from '@/components/Panel';
import { apiProposeCommunity } from '@/lib/api';

export default function NewCommunityPage() {
  const router = useRouter();
  return (
    <PanelPage title="Нова спільнота" parent={{ label: 'Мої спільноти', href: '/my/communities' }}>
      <p style={{ margin: '0 0 20px', maxWidth: 760, fontSize: 14, lineHeight: 1.6, color: 'var(--text-dim)' }}>
        Спільноту перевірить адміністратор сайту. Після схвалення вона зʼявиться в загальному списку, а ви станете її адміном.
      </p>
      <CommunityPageForm
        withName
        submitLabel="Надіслати на перевірку"
        onSubmit={async ({ description }, name) => {
          const { id } = await apiProposeCommunity({ name, description });
          router.push(`/my/communities/proposals/${id}`);
        }}
      />
    </PanelPage>
  );
}

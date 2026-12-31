'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import CommunityPageForm from '@/components/communities/CommunityPageForm';
import { ErrorNote, ListPlaceholder, PanelPage } from '@/components/Panel';
import { apiGetProposal, apiUpdateProposal, type CommunityProposal } from '@/lib/api';
import { formatApiError } from '@/lib/formatApiError';

export default function CommunityProposalPage() {
  const { id } = useParams<{ id: string }>();
  const [proposal, setProposal] = useState<CommunityProposal | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiGetProposal(id)
      .then((data) => active && setProposal(data))
      .catch((err: unknown) => active && setError(formatApiError(err)));
    return () => {
      active = false;
    };
  }, [id]);

  const returned = proposal?.reviewStatus === 'RETURNED';
  return (
    <PanelPage title="Заявка на спільноту" parent={{ label: 'Мої спільноти', href: '/my/communities' }}>
      <ErrorNote>{error}</ErrorNote>
      {!proposal && !error && <ListPlaceholder loading empty="" />}
      {proposal && (
        <>
          <p style={{ margin: '0 0 20px', fontSize: 14, color: returned ? 'var(--danger)' : 'var(--accent-text)', overflowWrap: 'anywhere' }}>
            {returned
              ? `Адміністратор просить виправити: ${proposal.reviewReason}`
              : 'Заявку надіслано на перевірку. Поки її не розглянули, ви можете додати обкладинку або змінити текст.'}
          </p>
          <CommunityPageForm
            withName
            initial={proposal}
            submitLabel={returned ? 'Надіслати знову' : 'Зберегти зміни'}
            onSubmit={async (payload, name) => setProposal(await apiUpdateProposal(id, { ...payload, name }))}
          />
        </>
      )}
    </PanelPage>
  );
}

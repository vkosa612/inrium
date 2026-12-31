'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { buttonStyle, cardStyle, ErrorNote, ListPlaceholder, PanelPage } from '@/components/Panel';
import { apiGetMyCommunities, type MyCommunities, type MyCommunity } from '@/lib/api';
import { formatApiError } from '@/lib/formatApiError';

const rowStyle = { ...cardStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' } as const;
const noteStyle = { marginTop: 4, fontSize: 13, color: 'var(--text-muted)' } as const;

function place({ status, isAdmin, community }: MyCommunity): string {
  const label = status === 'PENDING' ? 'Заявка чекає на рішення' : isAdmin ? 'Ви адмін' : 'Ви учасник';
  return community.isPublished ? label : `${label} · приховано з сайту`;
}

export default function MyCommunitiesPage() {
  const [data, setData] = useState<MyCommunities | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiGetMyCommunities()
      .then((next) => active && setData(next))
      .catch((err: unknown) => active && setError(formatApiError(err)));
    return () => {
      active = false;
    };
  }, []);

  const isEmpty = !data?.memberships.length && !data?.proposals.length;
  return (
    <PanelPage
      title="Мої спільноти"
      action={data && !data.proposals.length && <Link href="/my/communities/new" className="btn btn--primary">Створити спільноту</Link>}
    >
      <ErrorNote>{error}</ErrorNote>
      {isEmpty && !error && <ListPlaceholder loading={!data} empty="Ви ще не в жодній спільноті. Оберіть її в розділі «Спільноти» або створіть власну." />}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {data?.proposals.map((proposal) => (
          <li key={proposal.id} style={rowStyle}>
            <div>
              <div style={{ fontWeight: 700 }}>{proposal.name}</div>
              <div style={noteStyle}>
                {proposal.reviewStatus === 'PENDING' ? 'Нова спільнота на перевірці' : 'Потрібні правки'}
              </div>
              {proposal.reviewReason && <div style={{ ...noteStyle, color: 'var(--danger)' }}>Причина: {proposal.reviewReason}</div>}
            </div>
            <Link href={`/my/communities/proposals/${proposal.id}`} style={buttonStyle}>
              {proposal.reviewStatus === 'PENDING' ? 'Редагувати' : 'Виправити'}
            </Link>
          </li>
        ))}
        {data?.memberships.map((item) => (
          <li key={item.community.id} style={rowStyle}>
            <div>
              <div style={{ fontWeight: 700 }}>
                {item.community.isPublished
                  ? <Link href={`/communities/${item.community.slug}`} style={{ color: 'var(--text)' }}>{item.community.name}</Link>
                  : item.community.name}
              </div>
              <div style={noteStyle}>{place(item)}</div>
            </div>
            {item.isAdmin && (
              <Link href={`/my/communities/${item.community.id}`} style={buttonStyle}>
                Керувати{item.pendingCount > 0 && ` (нових заявок: ${item.pendingCount})`}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </PanelPage>
  );
}

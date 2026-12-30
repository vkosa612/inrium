'use client';

import { useState } from 'react';
import Link from 'next/link';
import { formatKyivDate } from '@inrium/shared';
import { buttonStyle, cardStyle, dangerButtonStyle, ErrorNote, ListPlaceholder, Pager, PanelPage } from '@/components/Panel';
import ReasonDialog from '@/components/games/ReasonDialog';
import { usePagedList } from '@/hooks/usePagedList';
import { apiDeleteContent, apiGetMyArticles, type ContentItemAdmin } from '@/lib/api';

const STATUS_LABEL = { DRAFT: 'Чернетка', PUBLISHED: 'Опубліковано', ARCHIVED: 'Архів' };
const fetchArticles = ({ page }: { page: number }) => apiGetMyArticles(page);

export default function MyArticlesPage() {
  const list = usePagedList<ContentItemAdmin, { page: number }>(fetchArticles, { page: 1 });
  const [deleting, setDeleting] = useState<ContentItemAdmin | null>(null);
  return (
    <PanelPage
      title="Мої статті"
      count={list.total}
      action={<Link href="/my/articles/new" className="btn btn--primary">Написати статтю</Link>}
    >
      {deleting && (
        <ReasonDialog
          title={`Видалити статтю «${deleting.title}»?`}
          reason="none"
          confirmLabel="Видалити"
          onConfirm={async () => {
            await apiDeleteContent(deleting.id);
            list.reload();
          }}
          onClose={() => setDeleting(null)}
        >
          Відновити її буде неможливо. Щоб лише сховати статтю з сайту, поставте їй статус «Чернетка».
        </ReasonDialog>
      )}
      <ErrorNote>{list.error}</ErrorNote>
      {list.items.length === 0 && !list.error && <ListPlaceholder loading={list.loading} empty="Ви ще не написали жодної статті." />}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {list.items.map((article) => (
          <li key={article.id} style={{ ...cardStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 700 }}>
                {article.status === 'PUBLISHED'
                  ? <Link href={`/content/${article.slug}`} style={{ color: 'var(--text)' }}>{article.title}</Link>
                  : article.title}
              </div>
              <div style={{ marginTop: 4, fontSize: 13, color: 'var(--text-muted)' }}>
                {STATUS_LABEL[article.status]} · {formatKyivDate(article.publishedAt ?? article.createdAt, 'short')}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <Link href={`/my/articles/${article.id}/edit`} style={buttonStyle}>Редагувати</Link>
              <button type="button" onClick={() => setDeleting(article)} style={dangerButtonStyle}>Видалити</button>
            </div>
          </li>
        ))}
      </ul>
      <Pager page={list.query.page} totalPages={list.totalPages} onPage={list.setPage} />
    </PanelPage>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import ContentForm from '@/components/admin/ContentForm';
import { ErrorNote, ListPlaceholder, PanelPage } from '@/components/Panel';
import { apiGetMyArticle, type ContentItemAdmin } from '@/lib/api';
import { formatApiError } from '@/lib/formatApiError';

export default function EditArticlePage() {
  const { id } = useParams<{ id: string }>();
  const [article, setArticle] = useState<ContentItemAdmin | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiGetMyArticle(id)
      .then((data) => active && setArticle(data))
      .catch((err: unknown) => active && setError(formatApiError(err, 'Не вдалося завантажити статтю')));
    return () => {
      active = false;
    };
  }, [id]);

  return (
    <PanelPage title="Редагувати статтю" parent={{ label: 'Мої статті', href: '/my/articles' }}>
      <ErrorNote>{error}</ErrorNote>
      {article ? (
        <ContentForm initial={article} basePath="/my/articles" articleOnly />
      ) : (
        !error && <ListPlaceholder loading empty="" />
      )}
    </PanelPage>
  );
}

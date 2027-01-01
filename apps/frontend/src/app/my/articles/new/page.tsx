import ContentForm from '@/components/admin/ContentForm';
import { PanelPage } from '@/components/Panel';

export default function NewArticlePage() {
  return (
    <PanelPage title="Нова стаття" parent={{ label: 'Мої статті', href: '/my/articles' }}>
      <ContentForm basePath="/my/articles" articleOnly />
    </PanelPage>
  );
}

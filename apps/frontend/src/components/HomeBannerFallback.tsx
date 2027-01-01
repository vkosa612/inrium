import EditorialHero, { type HeroMedia } from '@/components/banner/EditorialHero';
import type { ContentCardItem } from '@/lib/api';

/** Слайдів немає або API недоступний: лише назва сайту, без рекламних текстів. */
export default function HomeBannerFallback({ rail = [], media }: { rail?: ContentCardItem[]; media?: HeroMedia | null }) {
  return (
    <div className="home-banner-fallback">
      <EditorialHero title="INRIUM" text="Платформа для настільних рольових ігор" rail={rail} media={media} />
    </div>
  );
}

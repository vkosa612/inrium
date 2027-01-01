'use client';

import { useEffect, useState } from 'react';
import BannerCanvas from '@/components/banner/BannerCanvas';
import EditorialHero, { type HeroMedia } from '@/components/banner/EditorialHero';
import type { ContentCardItem } from '@/lib/api';
import { BANNER_BREAKPOINTS, isSparseBannerDocument, type BannerDocument } from '@/lib/banner-document';

export default function BannerSlider({
  slides, rail = [], media,
}: {
  slides: { id: string; document: BannerDocument }[];
  rail?: ContentCardItem[];
  media?: HeroMedia | null;
}) {
  const [index, setIndex] = useState(0);
  const slide = slides[Math.min(index, Math.max(slides.length - 1, 0))];
  const title = slide?.document.elements.find((element) => element.type === 'text' && !element.hidden)?.text ?? 'INRIUM';
  const sparse = Boolean(slide && isSparseBannerDocument(slide.document));

  useEffect(() => {
    setIndex(0);
  }, [slides]);

  if (!slide) return null;

  const go = (next: number) => setIndex((next + slides.length) % slides.length);

  return (
    <section
      className={`home-banner-slider${sparse ? ' home-banner-slider--compact' : ''}`}
      aria-roledescription="carousel"
      aria-label="Банери головної"
      tabIndex={slides.length > 1 ? 0 : undefined}
      onKeyDown={(event) => {
        if (slides.length < 2) return;
        if (event.key === 'ArrowLeft') { event.preventDefault(); go(index - 1); }
        if (event.key === 'ArrowRight') { event.preventDefault(); go(index + 1); }
      }}
    >
      {sparse ? (
        <EditorialHero document={slide.document} rail={rail} media={media} />
      ) : (
        <>
          <h1 className="visually-hidden">{title}</h1>
          <div className="home-banner-slider__viewport">
            {BANNER_BREAKPOINTS.map((breakpoint) => (
              <div key={breakpoint} className={`home-banner-slider__bp home-banner-slider__bp--${breakpoint}`}>
                <BannerCanvas document={slide.document} breakpoint={breakpoint} preview={false} fluid />
              </div>
            ))}
          </div>
        </>
      )}
      {slides.length > 1 && (
        <div className="home-banner-slider__controls">
          <button type="button" className="icon-btn" aria-label="Попередній банер" onClick={() => go(index - 1)}>‹</button>
          <div className="home-banner-slider__dots" role="tablist" aria-label="Слайди банера">
            {slides.map((item, itemIndex) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={itemIndex === index}
                aria-label={`Банер ${itemIndex + 1}`}
                className={itemIndex === index ? 'is-active' : undefined}
                onClick={() => setIndex(itemIndex)}
              />
            ))}
          </div>
          <button type="button" className="icon-btn" aria-label="Наступний банер" onClick={() => go(index + 1)}>›</button>
        </div>
      )}
    </section>
  );
}

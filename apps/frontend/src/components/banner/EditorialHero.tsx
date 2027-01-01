'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import CoverImage from '@/components/CoverImage';
import { resolveMediaUrl, type ContentCardItem } from '@/lib/api';
import { coverFocusFromEntity } from '@/lib/cover-focus';
import type { BannerDocument } from '@/lib/banner-document';
import { isSafeLinkUrl } from '@/lib/safe-link-url';

const TYPE_LABEL: Record<string, string> = {
  NEWS: 'Новини',
  ARTICLE: 'Стаття',
  HELP_PAGE: 'Довідка',
};

const COVER_FILL = { position: 'absolute', inset: 0 } as const;

export interface HeroMedia {
  src: string;
  focus?: { x: number; y: number; scale: number };
}

interface EditorialHeroProps {
  document?: BannerDocument;
  title?: string;
  text?: string;
  rail?: ContentCardItem[];
  media?: HeroMedia | null;
}

function bannerMedia(document?: BannerDocument): HeroMedia | null {
  if (!document) return null;
  const src = resolveMediaUrl(document.background.imageUrl || document.background.mobileImageUrl);
  if (!src) return null;
  return {
    src,
    focus: { x: document.background.focusX, y: document.background.focusY, scale: document.background.focusScale },
  };
}

export default function EditorialHero({
  document, title, text, rail = [], media,
}: EditorialHeroProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canScroll, setCanScroll] = useState(false);
  const texts = document?.elements.filter((element) => element.type === 'text' && !element.hidden) ?? [];
  const buttons = document?.elements.filter((element) => element.type === 'button' && !element.hidden && element.href && isSafeLinkUrl(element.href)) ?? [];
  const heading = texts[0]?.text || title || 'INRIUM';
  const extra = texts.slice(1).map((element) => element.text).filter(Boolean);
  const subtitle = extra[0] || text;
  const image = bannerMedia(document) ?? media;
  const badge = rail[0] ? (TYPE_LABEL[rail[0].type] ?? rail[0].type) : 'INRIUM';

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const update = () => setCanScroll(track.scrollWidth > track.clientWidth + 4);
    update();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(track);
    track.addEventListener('scroll', update, { passive: true });
    return () => {
      observer?.disconnect();
      track.removeEventListener('scroll', update);
    };
  }, [rail.length]);

  const scrollRail = (direction: number) => {
    trackRef.current?.scrollBy({ left: direction * Math.max(trackRef.current.clientWidth * 0.8, 240), behavior: 'smooth' });
  };

  return (
    <section className="home-hero-editorial">
      <div className="home-hero-editorial__media">
        {image && <CoverImage src={image.src} alt="" focus={image.focus} style={COVER_FILL} />}
      </div>
      <div className="home-hero-editorial__shade" />
      <div className="page-container home-hero-editorial__copy">
        <p className="home-hero-editorial__badge">{badge}</p>
        <h1 className="home-hero-editorial__title">{heading}</h1>
        {subtitle && <p className="home-hero-editorial__text">{subtitle}</p>}
        {buttons.length > 0 && (
          <div className="home-hero-editorial__actions">
            {buttons.map((element) => (
              element.href!.startsWith('/')
                ? <Link key={element.id} href={element.href!} className="btn btn--primary">{element.text || 'Детальніше'}</Link>
                : <a key={element.id} href={element.href} className="btn btn--primary" {...(element.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{element.text || 'Детальніше'}</a>
            ))}
          </div>
        )}
      </div>
      {rail.length > 0 && (
        <div className="page-container home-hero-editorial__rail">
          {canScroll && (
            <button type="button" className="home-hero-editorial__arrow home-hero-editorial__arrow--prev" aria-label="Попередні матеріали" onClick={() => scrollRail(-1)}>‹</button>
          )}
          <div ref={trackRef} className="home-hero-editorial__track">
            {rail.map((item) => {
              const src = resolveMediaUrl(item.coverImageUrl);
              const label = TYPE_LABEL[item.type] ?? item.type;
              return (
                <Link key={item.id} href={`/content/${item.slug}`} className="home-hero-editorial__card">
                  <span className="home-hero-editorial__card-media">
                    {src
                      ? <CoverImage src={src} alt="" focus={coverFocusFromEntity(item)} style={COVER_FILL} />
                      : <span className="home-hero-editorial__card-fallback">{label}</span>}
                  </span>
                  <span className="home-hero-editorial__card-shade" />
                  <span className="home-hero-editorial__card-copy">
                    <span className="home-hero-editorial__card-title">{item.title}</span>
                    <span className="home-hero-editorial__card-meta">{label}</span>
                  </span>
                </Link>
              );
            })}
          </div>
          {canScroll && (
            <button type="button" className="home-hero-editorial__arrow home-hero-editorial__arrow--next" aria-label="Наступні матеріали" onClick={() => scrollRail(1)}>›</button>
          )}
        </div>
      )}
    </section>
  );
}

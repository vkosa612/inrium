'use client';

import type { CSSProperties } from 'react';
import Link from 'next/link';
import CoverImage from '@/components/CoverImage';
import { resolveMediaUrl } from '@/lib/api';
import {
  layoutFor,
  type BannerBreakpoint,
  type BannerDocument,
  type BannerElement,
} from '@/lib/banner-document';
import { isSafeLinkUrl } from '@/lib/safe-link-url';

function px(value: number, canvasWidth: number, scaled: boolean) {
  return scaled ? `${(value / canvasWidth) * 100}cqw` : value;
}

function ButtonView({
  element, preview, canvasWidth, scaled,
}: { element: BannerElement; preview: boolean; canvasWidth: number; scaled: boolean }) {
  const style: CSSProperties = {
    width: '100%', height: '100%', borderRadius: px(element.radius ?? 10, canvasWidth, scaled),
    fontSize: px(element.fontSize ?? 16, canvasWidth, scaled), fontWeight: element.fontWeight,
    color: element.color, background: element.buttonStyle === 'outline' ? 'transparent' : element.background,
    border: element.buttonStyle === 'outline' ? `1px solid ${element.color ?? '#f9f9f9'}` : '1px solid transparent',
    display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', padding: '0 12px',
  };
  const text = element.text || 'Кнопка';
  if (preview || !element.href || !isSafeLinkUrl(element.href)) return <span style={style}>{text}</span>;
  if (element.href.startsWith('/')) return <Link href={element.href} style={style}>{text}</Link>;
  return element.newTab
    ? <a href={element.href} target="_blank" rel="noopener noreferrer" style={style}>{text}</a>
    : <a href={element.href} rel="noopener noreferrer" style={style}>{text}</a>;
}

export default function BannerCanvas({
  document, breakpoint, preview = false, heading = false, fluid = false, fill = false,
}: {
  document: BannerDocument;
  breakpoint: BannerBreakpoint;
  preview?: boolean;
  heading?: boolean;
  fluid?: boolean;
  fill?: boolean;
}) {
  const canvas = document.canvas[breakpoint];
  const scaled = !fill;
  const mobile = breakpoint === 'mobile' || breakpoint === 'small';
  const image = resolveMediaUrl(mobile ? (document.background.mobileImageUrl || document.background.imageUrl) : document.background.imageUrl);
  const focus = mobile
    ? { x: document.background.mobileFocusX, y: document.background.mobileFocusY, scale: document.background.mobileFocusScale }
    : { x: document.background.focusX, y: document.background.focusY, scale: document.background.focusScale };
  const gradient = document.background.gradientFrom && document.background.gradientTo
    ? `linear-gradient(135deg, ${document.background.gradientFrom}, ${document.background.gradientTo})`
    : document.background.color;
  const firstText = document.elements.find((element) => element.type === 'text' && !element.hidden);

  return (
    <div
      className="banner-canvas"
      style={fill
        ? { width: '100%', height: '100%', background: gradient }
        : fluid
          ? { width: '100%', aspectRatio: `${canvas.width} / ${canvas.height}`, background: gradient }
          : { width: canvas.width, height: canvas.height, background: gradient }}
    >
      {image && (
        <div className="banner-canvas__media">
          <CoverImage src={image} alt="" focus={focus} />
        </div>
      )}
      {image && document.background.overlayOpacity > 0 && (
        <div className="banner-canvas__overlay" style={{ background: document.background.overlayColor, opacity: document.background.overlayOpacity / 100 }} />
      )}
      {document.elements.filter((element) => !element.hidden).sort((a, b) => a.zIndex - b.zIndex).map((element) => {
        const box = layoutFor(element, breakpoint);
        const style: CSSProperties = {
          left: `${box.x}%`, top: `${box.y}%`, width: `${box.w}%`, height: `${box.h}%`, zIndex: element.zIndex,
        };
        return (
          <div key={element.id} className="banner-canvas__element" style={style} data-element-id={element.id}>
            {element.type === 'text' && (
              heading && firstText?.id === element.id
                ? <h1 style={textStyle(element, canvas.width, scaled)}>{element.text}</h1>
                : <div style={textStyle(element, canvas.width, scaled)}>{element.text}</div>
            )}
            {element.type === 'image' && element.imageUrl && (
              <CoverImage
                src={resolveMediaUrl(element.imageUrl) ?? element.imageUrl}
                alt=""
                focus={{ x: element.focusX, y: element.focusY, scale: element.focusScale }}
                radius={px(element.radius ?? 0, canvas.width, scaled)}
                style={{ opacity: element.opacity, height: '100%' }}
              />
            )}
            {element.type === 'button' && <ButtonView element={element} preview={preview} canvasWidth={canvas.width} scaled={scaled} />}
            {element.type === 'shape' && (
              <div style={{
                width: '100%', height: '100%', background: element.background, opacity: element.opacity,
                borderRadius: element.shape === 'ellipse' ? '50%' : px(element.radius ?? 0, canvas.width, scaled),
                border: `${element.borderWidth ?? 0}px solid ${element.borderColor ?? 'transparent'}`,
              }} />
            )}
          </div>
        );
      })}
    </div>
  );
}

function textStyle(element: BannerElement, canvasWidth: number, scaled: boolean): CSSProperties {
  return {
    margin: 0, width: '100%', height: '100%', color: element.color,
    fontFamily: element.fontFamily === 'inherit' ? 'inherit' : 'var(--font-inter), Inter, sans-serif',
    fontSize: px(element.fontSize ?? 16, canvasWidth, scaled), fontWeight: element.fontWeight,
    textAlign: element.align, lineHeight: element.lineHeight, overflow: 'hidden',
  };
}

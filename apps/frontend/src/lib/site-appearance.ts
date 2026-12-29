import type { CSSProperties } from 'react';
import { resolveMediaUrl } from '@/lib/api';
import { publicData } from '@/lib/cache-tags';
import { apiFetch } from '@/lib/http';

export const SIDE_BACKGROUND_FITS = ['COVER', 'CONTAIN', 'REPEAT'] as const;
export type SideBackgroundFit = (typeof SIDE_BACKGROUND_FITS)[number];

export interface SiteAppearance {
  sideBackgroundColor: string;
  sideBackgroundImageUrl: string | null;
  sideBackgroundFit: SideBackgroundFit;
}

export const DEFAULT_SITE_APPEARANCE: SiteAppearance = {
  sideBackgroundColor: '',
  sideBackgroundImageUrl: null,
  sideBackgroundFit: 'COVER',
};

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

export function parseSiteAppearance(value: unknown): SiteAppearance {
  if (!value || typeof value !== 'object') return DEFAULT_SITE_APPEARANCE;
  const raw = value as Partial<SiteAppearance>;
  const fit = SIDE_BACKGROUND_FITS.includes(raw.sideBackgroundFit as SideBackgroundFit)
    ? (raw.sideBackgroundFit as SideBackgroundFit)
    : 'COVER';
  const color = typeof raw.sideBackgroundColor === 'string' && HEX_COLOR.test(raw.sideBackgroundColor)
    ? raw.sideBackgroundColor
    : '';
  const image = typeof raw.sideBackgroundImageUrl === 'string' ? raw.sideBackgroundImageUrl.trim() : '';
  return {
    sideBackgroundColor: color,
    sideBackgroundImageUrl: image || null,
    sideBackgroundFit: fit,
  };
}

export async function loadSiteAppearance(): Promise<SiteAppearance> {
  try {
    return parseSiteAppearance(await apiFetch<SiteAppearance>('/site-appearance', publicData(['appearance'])));
  } catch {
    return DEFAULT_SITE_APPEARANCE;
  }
}

/** CSS-змінні бічних смуг. Порожній колір лишає токен теми. */
export function appearanceCssVars(appearance: SiteAppearance): CSSProperties {
  const image = resolveMediaUrl(appearance.sideBackgroundImageUrl);
  const size = appearance.sideBackgroundFit === 'CONTAIN' ? 'contain' : appearance.sideBackgroundFit === 'REPEAT' ? 'auto' : 'cover';
  const repeat = appearance.sideBackgroundFit === 'REPEAT' ? 'repeat' : 'no-repeat';
  return {
    ...(appearance.sideBackgroundColor ? { ['--side-bg-color' as string]: appearance.sideBackgroundColor } : {}),
    ['--side-bg-image' as string]: image ? `url("${image.replace(/"/g, '')}")` : 'none',
    ['--side-bg-size' as string]: size,
    ['--side-bg-repeat' as string]: repeat,
  };
}

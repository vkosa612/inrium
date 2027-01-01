import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import HomeBannerFallback from '@/components/HomeBannerFallback';
import { isSafeLinkUrl } from '@/lib/safe-link-url';

describe('HomeBannerFallback', () => {
  it('fallback не містить кнопок і старого тексту', () => {
    const html = renderToStaticMarkup(<HomeBannerFallback />);
    expect(html).toContain('INRIUM</h1>');
    expect(html).not.toContain('<a');
    expect(html).not.toContain('провідник');
  });
});

describe('isSafeLinkUrl', () => {
  it.each(['/', '/games?x=1#y', 'https://example.com', 'http://example.com/a'])('приймає %s', (v) => {
    expect(isSafeLinkUrl(v)).toBe(true);
  });
  it.each(['games', '//evil.example', '/\\evil.example', 'data:text/html,x', 'https:evil.example', 'https://u:p@e.com', '/a b'])(
    'відхиляє %s',
    (v) => {
      expect(isSafeLinkUrl(v)).toBe(false);
    },
  );
});

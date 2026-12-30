import { resolveThrottleTracker, isTrustedInternalRequest } from '../src/common/security/app-throttler.guard';
import type { FastifyRequest } from 'fastify';

function req(headers: Record<string, string>, ip = '10.0.0.8'): FastifyRequest {
  return { headers, ip } as unknown as FastifyRequest;
}

describe('Rate-limit tracker', () => {
  const original = process.env.INTERNAL_SSR_SECRET;

  afterEach(() => {
    if (original === undefined) delete process.env.INTERNAL_SSR_SECRET;
    else process.env.INTERNAL_SSR_SECRET = original;
  });

  it('без секрету ігнорує внутрішні заголовки і бере req.ip', () => {
    delete process.env.INTERNAL_SSR_SECRET;
    expect(
      resolveThrottleTracker(
        req({ 'x-inrium-internal': 'forged-secret-value', 'x-inrium-client-ip': '1.2.3.4' }),
      ),
    ).toBe('ip:10.0.0.8');
  });

  it('довіряє клієнтському IP лише з правильним INTERNAL_SSR_SECRET', () => {
    process.env.INTERNAL_SSR_SECRET = 'ssr-secret-value-32chars!!';
    expect(isTrustedInternalRequest(req({ 'x-inrium-internal': 'ssr-secret-value-32chars!!' }))).toBe(true);
    expect(
      resolveThrottleTracker(
        req({
          'x-inrium-internal': 'ssr-secret-value-32chars!!',
          'x-inrium-client-ip': '203.0.113.10',
        }),
      ),
    ).toBe('client:203.0.113.10');
  });

  it('підроблений секрет не дає обійти ліміт чужим IP', () => {
    process.env.INTERNAL_SSR_SECRET = 'ssr-secret-value-32chars!!';
    expect(
      resolveThrottleTracker(
        req({
          'x-inrium-internal': 'wrong-secret-value-32chars!',
          'x-inrium-client-ip': '198.51.100.9',
        }),
      ),
    ).toBe('ip:10.0.0.8');
  });
});

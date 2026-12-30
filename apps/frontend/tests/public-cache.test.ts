import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cache = vi.hoisted(() => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('next/cache', () => cache);

import { POST } from '@/app/internal/revalidate/route';
import { apiGetGameBySlug, apiGetGames } from '@/lib/api';
import { ApiRequestError } from '@/lib/http';
import { orNotFound } from '@/lib/or-not-found';

const SECRET = 'test-internal-secret';
const signal = (body: unknown, key?: string) =>
  POST(new Request('http://x/internal/revalidate', {
    method: 'POST',
    headers: key ? { 'x-internal-key': key } : {},
    body: JSON.stringify(body),
  }));

beforeEach(() => {
  vi.stubEnv('INTERNAL_API_SECRET', SECRET);
  cache.revalidateTag.mockClear();
  cache.revalidatePath.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('orNotFound', () => {
  it('404 від API → сторінка «не знайдено»', async () => {
    await expect(orNotFound(Promise.reject(new ApiRequestError('x', 404)))).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });

  it.each([429, 500, 503])('%i не стає «не знайдено»', async (status) => {
    const err = new ApiRequestError('x', status);
    await expect(orNotFound(Promise.reject(err))).rejects.toBe(err);
  });

  it('збій мережі не стає «не знайдено»', async () => {
    const err = new TypeError('fetch failed');
    await expect(orNotFound(Promise.reject(err))).rejects.toBe(err);
  });
});

describe('серверні запити до API', () => {
  const mockFetch = () => {
    const fn = vi.fn<(url: string, init: RequestInit & { next?: unknown }) => Promise<Response>>(
      async () => new Response(JSON.stringify({ success: true, data: {} })),
    );
    vi.stubGlobal('fetch', fn);
    return fn;
  };

  it('підписані службовим ключем і кешуються за мітками', async () => {
    const fn = mockFetch();
    await apiGetGameBySlug('a');
    const init = fn.mock.calls[0][1];
    expect(new Headers(init.headers).get('x-internal-key')).toBe(SECRET);
    expect(init.next).toEqual({ revalidate: 60, tags: ['games', 'users', 'systems'] });
  });

  it('пошук не кешується', async () => {
    const fn = mockFetch();
    await apiGetGames({ search: 'dnd' });
    expect(fn.mock.calls[0][1].cache).toBe('no-store');
    expect(fn.mock.calls[0][1].next).toBeUndefined();
  });
});

describe('POST /internal/revalidate', () => {
  it('без ключа або з чужим ключем відповідає 404 і нічого не скидає', async () => {
    expect((await signal({ tags: ['games'] })).status).toBe(404);
    expect((await signal({ tags: ['games'] }, 'wrong')).status).toBe(404);
    expect(cache.revalidateTag).not.toHaveBeenCalled();
  });

  it('скидає передані мітки, невідомі відхиляє', async () => {
    expect((await signal({ tags: ['games', 'users'] }, SECRET)).status).toBe(200);
    expect(cache.revalidateTag.mock.calls).toEqual([['games'], ['users']]);
    expect((await signal({ tags: ['games', 'oops'] }, SECRET)).status).toBe(400);
    expect(cache.revalidateTag).toHaveBeenCalledTimes(2);
  });

  it('all скидає весь сайт', async () => {
    expect((await signal({ all: true }, SECRET)).status).toBe(200);
    expect(cache.revalidatePath).toHaveBeenCalledWith('/', 'layout');
  });
});

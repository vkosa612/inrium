import { UserRole } from '@prisma/client';
import { emptyBannerDocument } from '../src/modules/home-banner/banner-document';
import { createLoggedInUser, resetDatabase } from './support/factories';
import { createTestApp, TestContext } from './support/test-app';
import type { TestClient } from './support/test-client';

describe('Слайди банера (/api/home-banner)', () => {
  let ctx: TestContext;
  let editor: TestClient;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.close();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.rateLimit.resetAll();
    editor = (await createLoggedInUser(ctx, { role: UserRole.EDITOR })).client;
  });

  it('без слайдів публічна відповідь порожня', async () => {
    const res = await ctx.client().get('/api/home-banner');
    expect(res.status).toBe(200);
    expect(res.data()).toEqual([]);
  });

  it('чернетка не публікується, публікація з’являється на сайті', async () => {
    const created = await editor.post('/api/home-banner/admin', {});
    expect(created.status).toBe(201);
    const id = created.data<{ id: string }>().id;
    expect((await ctx.client().get('/api/home-banner')).data()).toEqual([]);

    const document = emptyBannerDocument('Опублікований слайд');
    expect((await editor.put(`/api/home-banner/admin/${id}/draft`, { document })).status).toBe(200);
    expect((await ctx.client().get('/api/home-banner')).data()).toEqual([]);

    expect((await editor.post(`/api/home-banner/admin/${id}/publish`, {})).status).toBe(201);
    const published = (await ctx.client().get('/api/home-banner')).data<{ document: { elements: { text?: string }[] } }[]>();
    expect(published).toHaveLength(1);
    expect(published[0].document.elements.some((element) => element.text === 'Опублікований слайд')).toBe(true);
  });

  it('відхиляє небезпечний документ і невідомий колір', async () => {
    const created = await editor.post('/api/home-banner/admin', {});
    const id = created.data<{ id: string }>().id;
    const badUrl = emptyBannerDocument('Текст');
    badUrl.elements.push({
      ...badUrl.elements[0],
      id: 'btn',
      type: 'button',
      text: 'X',
      href: 'javascript:alert(1)',
    });
    expect((await editor.put(`/api/home-banner/admin/${id}/draft`, { document: badUrl })).status).toBe(400);

    const badColor = emptyBannerDocument('Текст');
    badColor.background.color = 'red';
    expect((await editor.put(`/api/home-banner/admin/${id}/draft`, { document: badColor })).status).toBe(400);
  });

  it('після видалення останнього слайда банер лишається порожнім', async () => {
    const id = (await editor.post('/api/home-banner/admin', {})).data<{ id: string }>().id;
    expect((await editor.post(`/api/home-banner/admin/${id}/publish`, {})).status).toBe(201);
    expect((await ctx.client().get('/api/home-banner')).data()).toHaveLength(1);

    expect((await editor.delete(`/api/home-banner/admin/${id}`)).status).toBe(200);
    expect((await ctx.client().get('/api/home-banner')).data()).toEqual([]);
    expect((await editor.get('/api/home-banner/admin')).data()).toEqual([]);
  });

  it('гравець не може створити слайд', async () => {
    const player = (await createLoggedInUser(ctx, { role: UserRole.PLAYER })).client;
    expect((await player.post('/api/home-banner/admin', {})).status).toBe(403);
  });

  it('зміна банера без CSRF-токена відхиляється', async () => {
    const res = await editor.send('POST', '/api/home-banner/admin', { body: {}, csrf: 'none' });
    expect(res.status).toBe(403);
    expect(res.field('code')).toBe('CSRF_INVALID');
  });
});

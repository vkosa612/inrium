import { ContentStatus, ContentType, UserRole } from '@prisma/client';
import { createGame, createLoggedInUser, resetDatabase } from './support/factories';
import { createTestApp, TestContext } from './support/test-app';

/**
 * Кожну відповідь тестового клієнта звірено з описом API (`support/openapi-check.ts`).
 * Тут — ендпоінти, яких не торкаються інші тести, з повністю заповненими й порожніми полями.
 */
describe('Відповіді збігаються з описом API', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.close();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.rateLimit.resetAll();
  });

  it('системи', async () => {
    const { client } = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
    const base = { description: 'Докладний опис системи для тесту.', status: ContentStatus.PUBLISHED };
    const full = await client.post('/api/systems', {
      ...base, title: 'Система повна', shortDescription: 'Коротко', genre: 'Фентезі', complexity: 'Середня', tags: ['d20'], imageUrl: '/uploads/a.png',
    });
    expect(full.status).toBe(201);
    expect((await client.post('/api/systems', { ...base, title: 'Система без деталей' })).status).toBe(201);
    const { id, slug } = full.data<{ id: string; slug: string }>();

    for (const url of ['/api/systems', `/api/systems/${slug}`, '/api/systems/admin/list', `/api/systems/admin/${id}`, '/api/home']) {
      expect((await client.get(url)).status).toBe(200);
    }
    expect((await client.patch(`/api/systems/${id}`, { title: 'Система змінена' })).status).toBe(200);
    expect((await client.delete(`/api/systems/${id}`)).status).toBe(204);
  });

  it('матеріали, довідка, пошук і закладки', async () => {
    const { client } = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
    const create = async (type: ContentType, title: string, extra: object = {}) => {
      const res = await client.post('/api/content', { type, title, content: 'Докладний текст матеріалу.', status: ContentStatus.PUBLISHED, ...extra });
      expect(res.status).toBe(201);
      return res.data<{ id: string; slug: string }>();
    };
    const article = await create(ContentType.ARTICLE, 'Тестова стаття', { excerpt: 'Коротко', isFeatured: true });
    const help = await create(ContentType.HELP_PAGE, 'Тестова довідка');
    const category = await ctx.prisma.category.create({ data: { name: 'Поради', slug: 'porady' } });
    const tag = await ctx.prisma.tag.create({ data: { name: 'Новачкам', slug: 'novachkam' } });
    await ctx.prisma.contentItem.update({
      where: { id: article.id },
      data: { categoryId: category.id, tags: { create: { tagId: tag.id } } },
    });
    await createGame(ctx.prisma, (await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER })).user.id);

    for (const url of [
      '/api/content/featured', `/api/content/admin/${article.id}`, `/api/content/${article.slug}`, '/api/help', `/api/help/${help.slug}`,
      `/api/search?q=${encodeURIComponent('Тестова')}`, '/api/search', '/api/home', '/api/sitemap', '/api/site-appearance',
    ]) {
      expect((await client.get(url)).status).toBe(200);
    }

    const target = `targetType=CONTENT&targetId=${article.id}`;
    expect((await client.get(`/api/bookmarks/check?${target}`)).data()).toEqual({ bookmarked: false, bookmarkId: null });
    const bookmark = (await client.post('/api/bookmarks', { targetType: 'CONTENT', targetId: article.id })).data<{ id: string }>();
    expect((await client.get(`/api/bookmarks/check?${target}`)).data()).toMatchObject({ bookmarked: true });
    expect((await client.delete(`/api/bookmarks/${bookmark.id}`)).status).toBe(200);
  });

  it('спільнота очима адміна сайту й гостя', async () => {
    const { client } = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
    const created = await client.post('/api/communities', { name: 'Тестова спільнота', description: 'Докладний опис спільноти.', isPublished: true });
    expect(created.status).toBe(201);
    const { id } = created.data<{ id: string }>();
    expect((await client.get(`/api/communities/${id}/membership`)).data()).toEqual({ membership: null });

    const master = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
    const game = await createGame(ctx.prisma, master.user.id);
    await ctx.prisma.game.update({ where: { id: game.id }, data: { communityId: id } });
    expect((await client.post(`/api/communities/${id}/games/${game.id}/untag`, { reason: 'Не про нас' })).status).toBe(200);
  });

  it('керування слайдами банера', async () => {
    const { client } = await createLoggedInUser(ctx, { role: UserRole.EDITOR });
    const base = '/api/home-banner/admin';
    const { id } = (await client.post(base, {})).data<{ id: string }>();
    const copy = (await client.post(`${base}/${id}/duplicate`, {})).data<{ id: string }>();
    expect((await client.get(`${base}/${id}`)).status).toBe(200);
    expect((await client.patch(`${base}/${id}`, { visible: false })).status).toBe(200);
    expect((await client.put(`${base}/reorder`, { ids: [copy.id, id] })).data()).toMatchObject([{ id: copy.id }, { id }]);
  });
});

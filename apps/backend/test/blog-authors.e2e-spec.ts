import { UserRole } from '@prisma/client';
import { createLoggedInUser, resetDatabase } from './support/factories';
import { makePng } from './support/images';
import { createTestApp, TestContext } from './support/test-app';

type LoggedIn = Awaited<ReturnType<typeof createLoggedInUser>>;
type Item = { id: string; slug: string; status: string };

describe('Автори блогу', () => {
  let ctx: TestContext;
  let admin: LoggedIn;
  let author: LoggedIn;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.close();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.rateLimit.resetAll();
    admin = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
    author = await createLoggedInUser(ctx, { isAuthor: true });
  });

  const article = { title: 'Як вести першу гру', type: 'ARTICLE', content: 'Текст статті', status: 'PUBLISHED' };
  const create = (who: LoggedIn, extra: object = {}) => who.client.post('/api/content', { ...article, ...extra });
  const setAuthor = (id: string, isAuthor: boolean) => admin.client.patch(`/api/users/${id}/rights`, { isAuthor });

  it('без права писати не можна; адмін його видає й забирає, це є в журналі', async () => {
    const player = await createLoggedInUser(ctx);
    expect((await create(player)).status).toBe(403);
    await setAuthor(player.user.id, true);
    expect((await player.client.get('/api/auth/me')).data()).toMatchObject({ isAuthor: true, role: 'PLAYER' });
    const { id, slug } = (await create(player)).data<Item>();
    expect((await ctx.client().get(`/api/content/${slug}`)).status).toBe(200);

    await setAuthor(player.user.id, false);
    expect((await player.client.patch(`/api/content/${id}`, { title: 'Після втрати права' })).status).toBe(403);
    expect((await player.client.delete(`/api/content/${id}`)).status).toBe(403);
    expect((await ctx.client().get(`/api/content/${slug}`)).status).toBe(200);
    expect((await ctx.prisma.adminAction.findMany({ orderBy: { createdAt: 'asc' } })).map((a) => a.type)).toEqual([
      'AUTHOR_GRANTED', 'AUTHOR_REVOKED',
    ]);
  });

  it('автор створює лише статті й не виділяє їх на головній', async () => {
    for (const type of ['NEWS', 'HELP_PAGE']) expect((await create(author, { type, title: `Матеріал ${type}` })).status).toBe(403);
    expect((await create(author, { isFeatured: true })).status).toBe(403);
    const { id } = (await create(author, { isFeatured: false })).data<Item>();
    expect((await author.client.patch(`/api/content/${id}`, { type: 'NEWS' })).status).toBe(403);
    expect((await author.client.patch(`/api/content/${id}`, { isFeatured: true })).status).toBe(403);
    expect((await author.client.patch(`/api/content/${id}`, { type: 'ARTICLE', isFeatured: false, title: 'Нова назва' })).status).toBe(200);
  });

  it('чужі статті автор не бачить і не змінює, редактор може все', async () => {
    const editor = await createLoggedInUser(ctx, { role: UserRole.EDITOR });
    const mine = (await create(author, { status: 'DRAFT' })).data<Item>();
    const other = (await create(editor, { title: 'Стаття редактора', status: 'DRAFT' })).data<Item>();

    const list = (await author.client.get('/api/content/my/articles')).data<{ items: Item[]; total: number }>();
    expect(list.items.map((i) => i.id)).toEqual([mine.id]);
    expect((await author.client.get(`/api/content/my/articles/${mine.id}`)).status).toBe(200);
    expect((await author.client.get(`/api/content/my/articles/${other.id}`)).status).toBe(404);
    expect((await author.client.get('/api/content/admin/list')).status).toBe(403);
    expect((await author.client.get(`/api/content/admin/${mine.id}`)).status).toBe(403);
    expect((await author.client.patch(`/api/content/${other.id}`, { title: 'Захоплено' })).status).toBe(403);
    expect((await author.client.delete(`/api/content/${other.id}`)).status).toBe(403);

    expect((await editor.client.patch(`/api/content/${mine.id}`, { status: 'ARCHIVED', isFeatured: true })).status).toBe(200);
    expect((await author.client.delete(`/api/content/${mine.id}`)).status).toBe(204);
  });

  it('автор завантажує обкладинки, гравець без права ні', async () => {
    const player = await createLoggedInUser(ctx);
    const file = { filename: 'a.png', contentType: 'image/png', content: makePng() };
    expect((await player.client.upload('/api/uploads/image', file)).status).toBe(403);
    expect((await author.client.upload('/api/uploads/image', file)).status).toBe(201);
  });
});

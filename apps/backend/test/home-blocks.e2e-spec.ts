import { UserRole } from '@prisma/client';
import { createLoggedInUser, resetDatabase } from './support/factories';
import { createTestApp, TestContext } from './support/test-app';

describe('Секції головної (/api/home-blocks)', () => {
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

  const publicTypes = async () =>
    (await ctx.client().get('/api/home-blocks')).data<Array<{ type: string }>>().map((b) => b.type);

  it('перемикач зберігається в БД і одразу впливає на публічний список', async () => {
    const block = await ctx.prisma.homePageBlock.create({ data: { type: 'HELP', title: 'Довідка', enabled: true } });
    const editor = (await createLoggedInUser(ctx, { role: UserRole.EDITOR })).client;
    expect(await publicTypes()).toEqual(['HELP']);

    expect((await editor.patch(`/api/home-blocks/${block.id}`, { enabled: false })).status).toBe(200);
    expect((await ctx.prisma.homePageBlock.findUnique({ where: { id: block.id } }))?.enabled).toBe(false);
    expect(await publicTypes()).toEqual([]);
  });
});

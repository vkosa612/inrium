import { GameStatus, UserRole } from '@prisma/client';
import { createGame, createLoggedInUser, resetDatabase } from './support/factories';
import { createTestApp, TestContext } from './support/test-app';

describe('Публічне читання і rate limit', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp({
      THROTTLE_LIMIT: '100',
      THROTTLE_PUBLIC_READ_LIMIT: '300',
      THROTTLE_TTL: '60000',
      INTERNAL_SSR_SECRET: 'ssr-secret-value-32chars!!',
    });
  });
  afterAll(async () => {
    await ctx.close();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.rateLimit.resetAll();
  });

  it('130 переглядів гри за хвилину не дають хибних 404', async () => {
    const gm = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
    const game = await createGame(ctx.prisma, gm.user.id, { slug: 'load-game', status: GameStatus.OPEN });
    const client = ctx.client({ ip: '10.9.0.1' });

    const statuses: number[] = [];
    for (let i = 0; i < 130; i += 1) {
      statuses.push((await client.get(`/api/games/${game.slug}`)).status);
    }

    expect(statuses.filter((status) => status === 404)).toHaveLength(0);
    expect(statuses.filter((status) => status === 200)).toHaveLength(130);
  });

  it('перевищення публічного ліміту дає 429, а не 404', async () => {
    const gm = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
    const game = await createGame(ctx.prisma, gm.user.id, { slug: 'limited-game', status: GameStatus.OPEN });
    const client = ctx.client({ ip: '10.9.0.2' });
    let last = 200;
    for (let i = 0; i < 301; i += 1) {
      last = (await client.get(`/api/games/${game.slug}`)).status;
    }
    expect(last).toBe(429);
    expect((await client.get('/api/games/missing-game-slug')).status).toBe(429);
  });

  it('підроблений внутрішній заголовок не обходить ліміт', async () => {
    const gm = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
    const game = await createGame(ctx.prisma, gm.user.id, { slug: 'spoof-game', status: GameStatus.OPEN });
    const client = ctx.client({ ip: '10.9.0.3' });
    let last = 200;
    for (let i = 0; i < 301; i += 1) {
      last = (
        await client.get(`/api/games/${game.slug}`, {
          headers: {
            'x-inrium-internal': 'totally-forged-secret-value',
            'x-inrium-client-ip': `198.51.100.${i % 200}`,
          },
        })
      ).status;
    }
    expect(last).toBe(429);
  });
});

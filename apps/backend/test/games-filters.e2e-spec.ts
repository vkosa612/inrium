import { ContentStatus, GamePriceUnit, GameStatus, UserRole } from '@prisma/client';
import {
  createApplication,
  createGame,
  createLoggedInUser,
  createUser,
  resetDatabase,
} from './support/factories';
import { createTestApp, TestContext } from './support/test-app';
import type { TestClient } from './support/test-client';

describe('Фільтри та параметри ігор (/api/games)', () => {
  let ctx: TestContext;
  let gm: { id: string };
  let gmClient: TestClient;
  let dndId: string;
  let cocId: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.close();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.rateLimit.resetAll();
    const master = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
    gm = master.user;
    gmClient = master.client;
    dndId = (
      await ctx.prisma.gameSystem.create({
        data: {
          title: 'D&D 5e',
          slug: 'dnd-5e',
          description: 'Фентезійна система для перевірок фільтрів.',
          status: ContentStatus.PUBLISHED,
          publishedAt: new Date(),
        },
      })
    ).id;
    cocId = (
      await ctx.prisma.gameSystem.create({
        data: {
          title: 'Call of Cthulhu',
          slug: 'coc',
          description: 'Горор-система для перевірок фільтрів.',
          status: ContentStatus.PUBLISHED,
          publishedAt: new Date(),
        },
      })
    ).id;
  });

  async function approvePlayers(gameId: string, count: number) {
    for (let i = 0; i < count; i++) {
      const player = await createUser(ctx.prisma);
      await createApplication(ctx.prisma, gameId, player.id, 'APPROVED');
    }
  }

  it('фільтрує за системою, вартістю, новачками та пошуком одночасно', async () => {
    await createGame(ctx.prisma, gm.id, {
      title: 'Підземелля для новачків',
      slug: 'dnd-free-beginner',
      gameSystemId: dndId,
      beginnerFriendly: true,
    });
    await createGame(ctx.prisma, gm.id, {
      title: 'Платний горор',
      slug: 'coc-paid',
      gameSystemId: cocId,
      isPaid: true,
      priceMinor: 25000,
      currency: 'UAH',
      priceUnit: GamePriceUnit.SESSION,
    });

    const filtered = (
      await ctx.client().get(
        `/api/games?gameSystemId=${dndId}&isPaid=false&beginnerFriendly=true&search=новачків`,
      )
    ).data<{ items: Array<{ slug: string }>; total: number }>();

    expect(filtered.total).toBe(1);
    expect(filtered.items.map((item) => item.slug)).toEqual(['dnd-free-beginner']);
  });

  it('фільтрує заповненість без урахування PENDING і не плутає FINISHED із повним складом', async () => {
    const open = await createGame(ctx.prisma, gm.id, { slug: 'open-seats', maxPlayers: 5 });
    await approvePlayers(open.id, 3);
    const pending = await createUser(ctx.prisma);
    await createApplication(ctx.prisma, open.id, pending.id, 'PENDING');

    const almost = await createGame(ctx.prisma, gm.id, { slug: 'almost-full', maxPlayers: 4, status: GameStatus.OPEN });
    await approvePlayers(almost.id, 3);

    const full = await createGame(ctx.prisma, gm.id, { slug: 'full-game', maxPlayers: 2, status: GameStatus.FULL });
    await approvePlayers(full.id, 2);

    const finished = await createGame(ctx.prisma, gm.id, {
      slug: 'finished-game',
      maxPlayers: 5,
      status: GameStatus.FINISHED,
    });
    await approvePlayers(finished.id, 2);

    const available = (await ctx.client().get('/api/games?occupancy=available')).data<{ items: Array<{ slug: string; available: number }> }>();
    expect(available.items.map((item) => item.slug).sort()).toEqual(['almost-full', 'open-seats']);
    expect(available.items.find((item) => item.slug === 'open-seats')?.available).toBe(2);

    const almostFull = (await ctx.client().get('/api/games?occupancy=almost_full')).data<{ items: Array<{ slug: string }> }>();
    expect(almostFull.items.map((item) => item.slug).sort()).toEqual(['almost-full', 'open-seats']);

    const closed = (await ctx.client().get('/api/games?occupancy=closed')).data<{ items: Array<{ slug: string; available: number | null }> }>();
    expect(closed.items.map((item) => item.slug).sort()).toEqual(['finished-game', 'full-game']);
    expect(closed.items.find((item) => item.slug === 'finished-game')?.available).toBe(3);
  });

  it('порожній результат, пагінація і приватні ігри', async () => {
    await createGame(ctx.prisma, gm.id, { slug: 'public-a', title: 'Alpha table' });
    await createGame(ctx.prisma, gm.id, { slug: 'public-b', title: 'Beta table' });
    await createGame(ctx.prisma, gm.id, { slug: 'secret-draft', status: GameStatus.DRAFT, beginnerFriendly: true });
    await createGame(ctx.prisma, gm.id, { slug: 'cancelled', status: GameStatus.CANCELLED, isPaid: true, priceMinor: 100, currency: 'UAH', priceUnit: GamePriceUnit.SESSION });

    const empty = (await ctx.client().get('/api/games?search=немає-такої-гри')).data<{ items: unknown[]; total: number }>();
    expect(empty.total).toBe(0);
    expect(empty.items).toEqual([]);

    const page1 = (await ctx.client().get('/api/games?limit=1&page=1')).data<{ items: Array<{ slug: string }>; total: number; totalPages: number }>();
    const page2 = (await ctx.client().get('/api/games?limit=1&page=2')).data<{ items: Array<{ slug: string }>; total: number }>();
    expect(page1.total).toBe(2);
    expect(page1.totalPages).toBe(2);
    expect(page1.items).toHaveLength(1);
    expect(page2.items).toHaveLength(1);
    expect(page1.items[0].slug).not.toBe(page2.items[0].slug);

    const leaked = (await ctx.client().get('/api/games?beginnerFriendly=true&isPaid=true')).data<{ items: Array<{ slug: string }> }>();
    expect(leaked.items.map((item) => item.slug)).not.toContain('secret-draft');
    expect(leaked.items.map((item) => item.slug)).not.toContain('cancelled');
    expect((await ctx.client().get('/api/games/secret-draft')).status).toBe(404);
  });

  it('відхиляє некоректні query parameters', async () => {
    expect((await ctx.client().get('/api/games?occupancy=maybe')).status).toBe(400);
    expect((await ctx.client().get('/api/games?isPaid=maybe')).status).toBe(400);
    expect((await ctx.client().get('/api/games?beginnerFriendly=yes')).status).toBe(400);
    expect((await ctx.client().get('/api/games?page=0')).status).toBe(400);
  });

  it('старі записи отримують безпечні значення, платна гра валідується', async () => {
    const legacy = await createGame(ctx.prisma, gm.id, { slug: 'legacy-game' });
    const listed = (await ctx.client().get('/api/games/legacy-game')).data<{
      isPaid: boolean;
      beginnerFriendly: boolean;
      priceMinor: number | null;
    }>();
    expect(listed.isPaid).toBe(false);
    expect(listed.beginnerFriendly).toBe(false);
    expect(listed.priceMinor).toBeNull();
    expect(legacy.isPaid).toBe(false);

    const paidMissing = await gmClient.post('/api/games', {
      title: 'Платна без ціни',
      description: 'Опис платної гри без вартості для перевірки.',
      isPaid: true,
    });
    expect(paidMissing.status).toBe(400);

    const created = await gmClient.post('/api/games', {
      title: 'Платна кампанія',
      description: 'Опис платної кампанії з коректною вартістю.',
      status: 'OPEN',
      isPaid: true,
      priceMinor: 19900,
      currency: 'UAH',
      priceUnit: 'CAMPAIGN',
      beginnerFriendly: true,
      gameSystemId: dndId,
      maxPlayers: 4,
    });
    expect(created.status).toBe(201);
    const body = created.data<{ slug: string; isPaid: boolean; priceMinor: number; beginnerFriendly: boolean }>();
    expect(body.isPaid).toBe(true);
    expect(body.priceMinor).toBe(19900);
    expect(body.beginnerFriendly).toBe(true);
  });

  it('паралельний approve не перевищує місткість', async () => {
    const game = await createGame(ctx.prisma, gm.id, { maxPlayers: 1 });
    const [u1, u2] = await Promise.all([createUser(ctx.prisma), createUser(ctx.prisma)]);
    const apps = await Promise.all([u1, u2].map((user) => createApplication(ctx.prisma, game.id, user.id)));
    const results = await Promise.all(
      apps.map((app) => gmClient.patch(`/api/games/${game.id}/applications/${app.id}/approve`)),
    );
    expect(results.filter((result) => result.status === 200)).toHaveLength(1);
    expect(results.filter((result) => result.status === 409)).toHaveLength(1);
    expect(await ctx.prisma.gameApplication.count({ where: { gameId: game.id, status: 'APPROVED' } })).toBe(1);
  });
});

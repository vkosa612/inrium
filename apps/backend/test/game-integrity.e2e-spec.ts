import { GameStatus, UserRole } from '@prisma/client';
import {
  createApplication,
  createGame,
  createLoggedInUser,
  createUser,
  resetDatabase,
} from './support/factories';
import { createTestApp, TestContext } from './support/test-app';
import type { TestClient } from './support/test-client';

describe('Цілісність життєвого циклу ігор', () => {
  let ctx: TestContext;
  let gm: { id: string };
  let gmClient: TestClient;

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
  });

  it('збільшення місткості 1→4 знову відкриває авто-FULL', async () => {
    const game = await createGame(ctx.prisma, gm.id, { maxPlayers: 1, status: GameStatus.OPEN });
    const player = await createUser(ctx.prisma);
    const app = await createApplication(ctx.prisma, game.id, player.id);
    expect((await gmClient.patch(`/api/games/${game.id}/applications/${app.id}/approve`)).status).toBe(200);
    expect((await ctx.prisma.game.findUniqueOrThrow({ where: { id: game.id } })).status).toBe(GameStatus.FULL);

    const updated = await gmClient.patch(`/api/games/${game.id}`, { maxPlayers: 4 });
    expect(updated.status).toBe(200);
    expect(updated.data<{ status: string; maxPlayers: number }>().status).toBe('OPEN');
    expect(updated.data<{ maxPlayers: number }>().maxPlayers).toBe(4);
  });

  it('зменшення місткості нижче схвалених дає 400 і не створює 2/1', async () => {
    const game = await createGame(ctx.prisma, gm.id, { maxPlayers: 4 });
    const [p1, p2] = await Promise.all([createUser(ctx.prisma), createUser(ctx.prisma)]);
    await createApplication(ctx.prisma, game.id, p1.id, 'APPROVED');
    await createApplication(ctx.prisma, game.id, p2.id, 'APPROVED');

    const res = await gmClient.patch(`/api/games/${game.id}`, { maxPlayers: 1 });
    expect(res.status).toBe(400);
    const stored = await ctx.prisma.game.findUniqueOrThrow({ where: { id: game.id } });
    expect(stored.maxPlayers).toBe(4);
  });

  it('явне FULL майстра не відкривається саме після стороннього оновлення', async () => {
    const game = await createGame(ctx.prisma, gm.id, { maxPlayers: 4, status: GameStatus.FULL });
    const res = await gmClient.patch(`/api/games/${game.id}`, { title: 'Закритий набір майстром' });
    expect(res.status).toBe(200);
    expect((await ctx.prisma.game.findUniqueOrThrow({ where: { id: game.id } })).status).toBe(GameStatus.FULL);
  });

  it('не приймає заявку на гру з минулою датою і не ставить FINISHED автоматично', async () => {
    const game = await createGame(ctx.prisma, gm.id, {
      startsAt: new Date(Date.now() - 60 * 60 * 1000),
      status: GameStatus.OPEN,
    });
    const player = await createLoggedInUser(ctx);
    const res = await player.client.post(`/api/games/${game.id}/apply`, { message: 'пізно' });
    expect(res.status).toBe(409);
    expect((await ctx.prisma.game.findUniqueOrThrow({ where: { id: game.id } })).status).toBe(GameStatus.OPEN);
  });

  it('не дозволяє approve у CANCELLED і довільний перехід FINISHED→OPEN', async () => {
    const cancelled = await createGame(ctx.prisma, gm.id, { status: GameStatus.CANCELLED });
    const player = await createUser(ctx.prisma);
    const app = await createApplication(ctx.prisma, cancelled.id, player.id);
    expect((await gmClient.patch(`/api/games/${cancelled.id}/applications/${app.id}/approve`)).status).toBe(409);

    const finished = await createGame(ctx.prisma, gm.id, { status: GameStatus.FINISHED });
    expect((await gmClient.patch(`/api/games/${finished.id}`, { status: 'OPEN' })).status).toBe(409);
  });

  it('публічний список ставить майбутні ігри вище минулих і завершених, без DRAFT', async () => {
    await createGame(ctx.prisma, gm.id, {
      slug: 'future-game',
      title: 'Майбутня',
      startsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: GameStatus.OPEN,
    });
    await createGame(ctx.prisma, gm.id, {
      slug: 'past-game',
      title: 'Минула',
      startsAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      status: GameStatus.OPEN,
    });
    await createGame(ctx.prisma, gm.id, {
      slug: 'finished-game',
      title: 'Завершена',
      startsAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      status: GameStatus.FINISHED,
    });
    await createGame(ctx.prisma, gm.id, {
      slug: 'cancelled-game',
      title: 'Скасована',
      status: GameStatus.CANCELLED,
    });
    await createGame(ctx.prisma, gm.id, {
      slug: 'draft-game',
      title: 'Чернетка',
      status: GameStatus.DRAFT,
    });

    const list = (await ctx.client().get('/api/games?limit=10')).data<{ items: Array<{ slug: string }> }>();
    expect(list.items.map((item) => item.slug)).toEqual(['future-game', 'past-game', 'finished-game']);

    const home = (await ctx.client().get('/api/home')).data<{ games: Array<{ slug: string }> }>();
    expect(home.games[0]?.slug).toBe('future-game');
    expect(home.games.map((item) => item.slug)).not.toContain('draft-game');
  });

  it('видалення гри із заявками скасовує її і зберігає історію', async () => {
    const game = await createGame(ctx.prisma, gm.id);
    const player = await createUser(ctx.prisma);
    await createApplication(ctx.prisma, game.id, player.id);
    expect((await gmClient.delete(`/api/games/${game.id}`)).status).toBe(204);
    expect(await ctx.prisma.game.findUnique({ where: { id: game.id } })).toMatchObject({
      status: GameStatus.CANCELLED,
    });
    expect(await ctx.prisma.gameApplication.count({ where: { gameId: game.id } })).toBe(1);
  });

  it('зберігає історію рішень, дозволяє leave і блокує повторну заявку під час cooldown', async () => {
    const game = await createGame(ctx.prisma, gm.id, { maxPlayers: 2, status: GameStatus.OPEN });
    const player = await createLoggedInUser(ctx);
    const applied = await player.client.post(`/api/games/${game.id}/apply`, { message: 'візьміть мене' });
    expect(applied.status).toBe(201);
    const appId = applied.data<{ id: string }>().id;

    expect((await gmClient.patch(`/api/games/${game.id}/applications/${appId}/approve`)).status).toBe(200);
    expect((await player.client.patch(`/api/games/${game.id}/leave`)).status).toBe(200);
    expect((await ctx.prisma.gameApplication.findUniqueOrThrow({ where: { id: appId } })).status).toBe('LEFT');

    const history = await ctx.prisma.gameApplicationEvent.findMany({
      where: { applicationId: appId },
      orderBy: { createdAt: 'asc' },
    });
    expect(history.map((event) => event.toStatus)).toEqual(['PENDING', 'APPROVED', 'LEFT']);

    expect((await player.client.post(`/api/games/${game.id}/apply`, { message: 'повернутися' })).status).toBe(201);
    expect((await gmClient.patch(`/api/games/${game.id}/applications/${appId}/approve`)).status).toBe(200);
    expect((await gmClient.patch(`/api/games/${game.id}/applications/${appId}/remove`)).status).toBe(200);
    expect((await player.client.post(`/api/games/${game.id}/apply`, { message: 'одразу знову' })).status).toBe(409);

    const notices = (await player.client.get('/api/notifications')).data<{ items: Array<{ type: string }>; unread: number }>();
    expect(notices.items.some((item) => item.type === 'APPLICATION_APPROVED')).toBe(true);
    expect(notices.unread).toBeGreaterThan(0);
  });

  it('останнього адміністратора не можна понизити, конкурентне пониження лишає хоча б одного', async () => {
    const adminA = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
    const adminB = await createLoggedInUser(ctx, { role: UserRole.ADMIN });

    const selfDemote = await adminA.client.patch(`/api/users/${adminA.user.id}/role`, { role: 'PLAYER' });
    expect(selfDemote.status).toBe(200);

    const last = await adminB.client.patch(`/api/users/${adminB.user.id}/role`, { role: 'PLAYER' });
    expect(last.status).toBe(400);

    await ctx.prisma.user.update({ where: { id: adminA.user.id }, data: { role: 'ADMIN' } });
    const results = await Promise.all([
      adminA.client.patch(`/api/users/${adminA.user.id}/role`, { role: 'PLAYER' }),
      adminB.client.patch(`/api/users/${adminB.user.id}/role`, { role: 'PLAYER' }),
    ]);
    expect(results.filter((item) => item.status === 200).length).toBeGreaterThanOrEqual(1);
    expect(await ctx.prisma.user.count({ where: { role: 'ADMIN', status: 'ACTIVE' } })).toBeGreaterThanOrEqual(1);
  });
});

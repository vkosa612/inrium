import { GameApplicationStatus as App, GameStatus, UserRole, UserStatus } from '@prisma/client';
import {
  createApplication,
  createGame,
  createLoggedInUser,
  createUser,
  resetDatabase,
  TEST_PASSWORD,
} from './support/factories';
import { createTestApp, TestContext } from './support/test-app';

type LoggedIn = Awaited<ReturnType<typeof createLoggedInUser>>;

const PAST = new Date('2020-01-01T17:00:00Z');
const FUTURE = new Date('2099-01-01T17:00:00Z');

describe('Блокування акаунта', () => {
  let ctx: TestContext;
  let admin: LoggedIn;
  let master: LoggedIn;
  let player: LoggedIn;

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
    master = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
    player = await createLoggedInUser(ctx);
  });

  const block = (id: string, reason: unknown = 'Спам у заявках', by = admin) =>
    by.client.post(`/api/users/${id}/block`, { reason });
  const unblock = (id: string) => admin.client.post(`/api/users/${id}/unblock`);
  const login = (email: string, password = TEST_PASSWORD) => ctx.client().post('/api/auth/login', { email, password });
  const user = (id: string) => ctx.prisma.user.findUniqueOrThrow({ where: { id } });
  const status = async (id: string) => (await ctx.prisma.game.findUniqueOrThrow({ where: { id } })).status;
  const appStatus = async (id: string) => (await ctx.prisma.gameApplication.findUniqueOrThrow({ where: { id } })).status;
  const game = async (state: GameStatus, startsAt: Date | null, masterId = master.user.id) => {
    const created = await createGame(ctx.prisma, masterId, { status: state });
    return ctx.prisma.game.update({ where: { id: created.id }, data: { startsAt } });
  };

  it('причина обов’язкова, себе та адміна заблокувати не можна, двічі теж', async () => {
    expect((await block(player.user.id, '  ')).status).toBe(400);
    expect((await block(player.user.id, null)).status).toBe(400);
    expect((await block(admin.user.id)).status).toBe(403);
    const other = await createUser(ctx.prisma, { role: UserRole.ADMIN });
    expect((await block(other.id)).status).toBe(409);
    expect((await block(player.user.id, 'x', master)).status).toBe(403);
    expect((await block(player.user.id)).status).toBe(200);
    expect((await block(player.user.id)).status).toBe(409);
    expect((await unblock(master.user.id)).status).toBe(409);
    expect(await ctx.prisma.adminAction.count()).toBe(1);
  });

  it('усі сесії закрито, причину видно лише з правильним паролем', async () => {
    await block(player.user.id, 'Образи гравців');
    expect((await player.client.get('/api/auth/me')).status).toBe(401);
    expect((await player.client.post('/api/auth/refresh')).status).toBe(401);
    expect((await ctx.client().get(`/api/users/${player.user.id}`)).status).toBe(404);

    const right = await login(player.user.email);
    expect(right.status).toBe(403);
    expect(right.field('code')).toBe('ACCOUNT_BLOCKED');
    expect(right.field('message')).toContain('Образи гравців');

    const wrong = await login(player.user.email, 'WrongPass123!');
    const unknown = await login('nobody@example.test', 'WrongPass123!');
    expect([wrong.status, wrong.field('message'), wrong.field('code')]).toEqual([
      unknown.status, unknown.field('message'), unknown.field('code'),
    ]);
    expect(wrong.raw).not.toContain('Образи');
  });

  it('ігри: із заявками скасовано, порожні в чернетках, минулі завершено; перегляд каже те саме', async () => {
    const upcoming = await game(GameStatus.OPEN, FUTURE);
    const approved = await createApplication(ctx.prisma, upcoming.id, player.user.id, App.APPROVED);
    const other = await createUser(ctx.prisma);
    const pending = await createApplication(ctx.prisma, upcoming.id, other.id);
    const empty = await game(GameStatus.OPEN, FUTURE);
    const draft = await game(GameStatus.DRAFT, null);
    const past = await game(GameStatus.FULL, PAST);
    const played = await createApplication(ctx.prisma, past.id, player.user.id, App.APPROVED);
    const finished = await game(GameStatus.FINISHED, PAST);
    const cancelled = await game(GameStatus.CANCELLED, FUTURE);

    const preview = await admin.client.get(`/api/users/${master.user.id}/block-preview`);
    expect(preview.data()).toMatchObject({
      cancelledGames: [{ id: upcoming.id, approvedCount: 1, pendingCount: 1 }],
      draftedGameCount: 1,
      withdrawnApplicationCount: 0,
    });
    expect((await master.client.get(`/api/users/${master.user.id}/block-preview`)).status).toBe(403);

    expect((await block(master.user.id, 'Секретна причина')).status).toBe(200);
    expect(await Promise.all([upcoming, empty, draft, past, finished, cancelled].map((g) => status(g.id)))).toEqual([
      'CANCELLED', 'DRAFT', 'DRAFT', 'FINISHED', 'FINISHED', 'CANCELLED',
    ]);
    expect([await appStatus(approved.id), await appStatus(pending.id), await appStatus(played.id)]).toEqual([
      App.APPROVED, App.CLOSED, App.APPROVED,
    ]);

    const feed = await player.client.get('/api/notifications');
    expect(feed.data<{ items: Array<{ type: string }> }>().items.map((n) => n.type)).toEqual(['GAME_CANCELLED']);
    expect(feed.raw).not.toMatch(/Секретна|заблок/i);
    expect((await player.client.get('/api/games/my/applications')).raw).not.toMatch(/Секретна|заблок/i);

    const page = await ctx.client().get(`/api/games/${past.slug}`);
    expect(page.data()).toMatchObject({ master: { id: master.user.id, noProfile: true } });
    expect((await ctx.prisma.adminAction.findMany()).map((a) => [a.type, a.reason])).toEqual([
      ['USER_BLOCKED', 'Секретна причина'],
    ]);
  });

  it('заявки заблокованого гравця відкликано, місце звільнено, зіграна гра ціла', async () => {
    const full = await createGame(ctx.prisma, master.user.id, { status: GameStatus.FULL, maxPlayers: 1 });
    const seat = await createApplication(ctx.prisma, full.id, player.user.id, App.APPROVED);
    const played = await game(GameStatus.FINISHED, PAST);
    const old = await createApplication(ctx.prisma, played.id, player.user.id, App.APPROVED);
    await block(player.user.id);
    expect([await appStatus(seat.id), await status(full.id), await appStatus(old.id)]).toEqual([
      App.CANCELLED, 'OPEN', App.APPROVED,
    ]);
  });

  it('розблокування повертає лише вхід', async () => {
    const upcoming = await game(GameStatus.OPEN, FUTURE);
    await createApplication(ctx.prisma, upcoming.id, player.user.id);
    await block(master.user.id);
    expect((await unblock(master.user.id)).status).toBe(200);
    expect((await login(master.user.email)).status).toBe(200);
    expect(await status(upcoming.id)).toBe('CANCELLED');
    expect(await user(master.user.id)).toMatchObject({
      status: UserStatus.ACTIVE, role: UserRole.GAME_MASTER, blockedAt: null, blockReason: null,
    });
    expect((await ctx.prisma.adminAction.findMany({ orderBy: { createdAt: 'asc' } })).map((a) => a.type)).toEqual([
      'USER_BLOCKED', 'USER_UNBLOCKED',
    ]);
  });

  it('одночасна публікація чернетки не лишає відкритої гри заблокованого майстра', async () => {
    for (let i = 0; i < 5; i += 1) {
      const m = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
      const draft = await game(GameStatus.DRAFT, FUTURE, m.user.id);
      await Promise.all([
        m.client.patch(`/api/games/${draft.id}`, { status: 'OPEN' }),
        block(m.user.id),
      ]);
      expect(await status(draft.id)).toBe('DRAFT');
    }
  });

  it('список користувачів фільтрується за статусом і показує причину', async () => {
    await block(player.user.id, 'Спам');
    type Page = { items: Array<{ id: string; blockReason: string | null }>; total: number; hasNextPage: boolean };
    const blocked = (await admin.client.get('/api/users?status=BLOCKED')).data<Page>();
    expect(blocked).toMatchObject({ total: 1, items: [{ id: player.user.id, blockReason: 'Спам' }] });
    expect((await admin.client.get('/api/users?limit=2')).data<Page>()).toMatchObject({ total: 3, hasNextPage: true });
    expect((await admin.client.get('/api/users?status=DELETED')).status).toBe(400);
  });
});

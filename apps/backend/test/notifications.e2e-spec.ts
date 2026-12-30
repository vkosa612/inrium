import { GameApplicationStatus, GameEventType, GameStatus, UserRole } from '@prisma/client';
import { createApplication, createGame, createLoggedInUser, resetDatabase } from './support/factories';
import { createTestApp, type TestContext } from './support/test-app';
import type { TestClient } from './support/test-client';

type LoggedIn = Awaited<ReturnType<typeof createLoggedInUser>>;

interface Item {
  id: string;
  type: GameEventType;
  gameTitle: string;
  playerName: string | null;
  previousStartsAt: string | null;
  startsAt: string | null;
  url: string;
  reason: string | null;
  readAt: string | null;
}

describe('Сповіщення про заявки та ігри', () => {
  let ctx: TestContext;
  let master: LoggedIn;
  let player: LoggedIn;
  let game: Awaited<ReturnType<typeof createGame>>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(() => ctx.close());

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.rateLimit.resetAll();
    master = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
    player = await createLoggedInUser(ctx, { displayName: 'Олена' });
    game = await createGame(ctx.prisma, master.user.id, { title: 'Прокляття Страда' });
  });

  const items = async (client: TestClient) =>
    (await client.get('/api/notifications')).data<{ items: Item[] }>().items;
  const types = async (client: TestClient) => (await items(client)).map((i) => i.type);
  const apply = async (who = player) => {
    const res = await who.client.post(`/api/games/${game.id}/apply`, { message: 'Візьміть мене' });
    expect(res.status).toBe(201);
    return res.data<{ id: string }>().id;
  };
  const decide = (appId: string, action: string, who = master, body: object = {}) =>
    who.client.patch(`/api/games/${game.id}/applications/${appId}/${action}`, body);

  it('майстер дізнається про заявку, автор дії сповіщення не отримує', async () => {
    await apply();
    const [item] = await items(master.client);
    expect(item).toMatchObject({
      type: 'APPLICATION_SUBMITTED',
      gameTitle: 'Прокляття Страда',
      playerName: 'Олена',
      url: `/my/games/${game.id}/applications`,
      readAt: null,
    });
    expect(await items(player.client)).toEqual([]);
  });

  it.each([
    ['approve', 'APPLICATION_APPROVED'],
    ['reject', 'APPLICATION_REJECTED'],
  ])('гравець дізнається про рішення: %s', async (action, type) => {
    const appId = await apply();
    expect((await decide(appId, action)).status).toBe(200);
    expect(await items(player.client)).toEqual([
      expect.objectContaining({ type, url: '/my/applications' }),
    ]);
  });

  it('причину бачить гравець, а текст заявки в сповіщення майстра не потрапляє', async () => {
    const appId = await apply();
    await decide(appId, 'reject', master, { reason: 'Набрали досвідчених' });
    expect(await items(player.client)).toEqual([expect.objectContaining({ reason: 'Набрали досвідчених' })]);
    expect(await items(master.client)).toEqual([expect.objectContaining({ reason: null })]);
  });

  it('гравець дізнається про виключення, майстер про відкликання', async () => {
    const appId = await apply();
    await decide(appId, 'approve');
    await decide(appId, 'remove');
    expect(await types(player.client)).toEqual(['PLAYER_REMOVED', 'APPLICATION_APPROVED']);

    const other = await createLoggedInUser(ctx);
    const otherApp = await apply(other);
    expect((await decide(otherApp, 'cancel', other)).status).toBe(200);
    expect((await types(master.client))[0]).toBe('APPLICATION_WITHDRAWN');
  });

  describe('перенесення та скасування', () => {
    let approved: LoggedIn;
    let rejected: LoggedIn;

    beforeEach(async () => {
      approved = await createLoggedInUser(ctx);
      rejected = await createLoggedInUser(ctx);
      await ctx.prisma.game.update({
        where: { id: game.id },
        data: { startsAt: new Date('2027-01-15T17:00:30Z') },
      });
      await createApplication(ctx.prisma, game.id, player.user.id);
      await createApplication(ctx.prisma, game.id, approved.user.id, GameApplicationStatus.APPROVED);
      await createApplication(ctx.prisma, game.id, rejected.user.id, GameApplicationStatus.REJECTED);
    });

    it('нову дату бачать схвалені та ті, хто чекає рішення', async () => {
      const res = await master.client.patch(`/api/games/${game.id}`, { startsAt: '2027-01-16T17:00:00Z' });
      expect(res.status).toBe(200);
      for (const who of [player, approved]) {
        expect(await items(who.client)).toEqual([
          expect.objectContaining({
            type: 'GAME_RESCHEDULED',
            previousStartsAt: '2027-01-15T17:00:30.000Z',
            startsAt: '2027-01-16T17:00:00.000Z',
            url: `/games/${game.slug}`,
          }),
        ]);
      }
      expect(await items(rejected.client)).toEqual([]);
      expect(await items(master.client)).toEqual([]);

      // Сторінка скасованої гри віддає 404, тож старе сповіщення більше на неї не веде.
      await master.client.post(`/api/games/${game.id}/cancel`, {});
      expect((await items(player.client)).map((i) => i.url)).toEqual(['/my/applications', '/my/applications']);
    });

    it('збереження форми без зміни дати нічого не надсилає', async () => {
      await master.client.patch(`/api/games/${game.id}`, {
        title: 'Нова назва',
        status: 'OPEN',
        startsAt: '2027-01-15T17:00:00Z',
      });
      expect(await ctx.prisma.gameEvent.count()).toBe(0);
    });

    it('повторне скасування не дублює сповіщення', async () => {
      expect((await master.client.post(`/api/games/${game.id}/cancel`, {})).status).toBe(200);
      expect((await master.client.post(`/api/games/${game.id}/cancel`, {})).status).toBe(409);
      expect(await items(approved.client)).toEqual([
        expect.objectContaining({ type: 'GAME_CANCELLED', url: '/my/applications' }),
      ]);
      expect(await types(player.client)).toEqual(['GAME_CANCELLED']);
      expect(await items(rejected.client)).toEqual([]);
    });

    it('якщо гру скасував адміністратор, про це дізнається і майстер', async () => {
      const admin = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
      await admin.client.post(`/api/games/${game.id}/cancel`, {});
      expect(await items(master.client)).toEqual([
        expect.objectContaining({ type: 'GAME_CANCELLED', url: '/my/games' }),
      ]);
      expect((await ctx.prisma.gameEvent.findFirstOrThrow({ where: { type: 'GAME_CANCELLED' } })).actorRole).toBe('ADMIN');
    });
  });

  it('журнал зберігає кожну спробу з текстом і попереднім статусом', async () => {
    const appId = await apply();
    await decide(appId, 'reject');
    await player.client.post(`/api/games/${game.id}/apply`, { message: 'Друга спроба' });
    await decide(appId, 'approve');
    const events = await ctx.prisma.gameEvent.findMany({ orderBy: { createdAt: 'asc' } });
    expect(events.map((e) => [e.type, e.actorRole, e.note, e.data])).toEqual([
      ['APPLICATION_SUBMITTED', 'PLAYER', 'Візьміть мене', { previousStatus: null }],
      ['APPLICATION_REJECTED', 'MASTER', null, { previousStatus: 'PENDING' }],
      ['APPLICATION_SUBMITTED', 'PLAYER', 'Друга спроба', { previousStatus: 'REJECTED' }],
      ['APPLICATION_APPROVED', 'MASTER', null, { previousStatus: 'PENDING' }],
    ]);
  });

  it('одночасні рішення дають один підсумок і одну подію', async () => {
    const appId = await apply();
    const results = await Promise.all([
      decide(appId, 'approve'),
      decide(appId, 'reject'),
      decide(appId, 'cancel', player),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(await ctx.prisma.gameEvent.count({ where: { type: { not: 'APPLICATION_SUBMITTED' } } })).toBe(1);
  });

  it('одночасна подвійна подача створює одну заявку й одну подію', async () => {
    const send = () => player.client.post(`/api/games/${game.id}/apply`, {});
    await player.client.fetchCsrfToken();
    const results = await Promise.all([send(), send(), send()]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await ctx.prisma.gameEvent.count()).toBe(1);
  });

  it('невдала дія не лишає ні події, ні сповіщення', async () => {
    await ctx.prisma.game.update({ where: { id: game.id }, data: { maxPlayers: 1 } });
    const other = await createLoggedInUser(ctx);
    await createApplication(ctx.prisma, game.id, other.user.id, GameApplicationStatus.APPROVED);
    const app = await createApplication(ctx.prisma, game.id, player.user.id);
    expect((await decide(app.id, 'approve')).status).toBe(409);
    expect(await ctx.prisma.gameEvent.count()).toBe(0);
    expect((await ctx.prisma.game.findUniqueOrThrow({ where: { id: game.id } })).status).toBe(GameStatus.OPEN);
  });

  it('збій запису сповіщень скасовує і саму дію', async () => {
    await ctx.prisma.$executeRawUnsafe(
      `ALTER TABLE "Notification" ADD CONSTRAINT test_reject CHECK (false) NOT VALID`,
    );
    try {
      expect((await player.client.post(`/api/games/${game.id}/apply`, {})).status).toBe(500);
    } finally {
      await ctx.prisma.$executeRawUnsafe(`ALTER TABLE "Notification" DROP CONSTRAINT test_reject`);
    }
    expect(await ctx.prisma.gameApplication.count()).toBe(0);
    expect(await ctx.prisma.gameEvent.count()).toBe(0);
  });

  describe('читання', () => {
    const count = async (client: TestClient) =>
      (await client.get('/api/notifications/unread-count')).data<{ count: number }>().count;

    it('позначає вибрані, потім усі, і лише свої', async () => {
      await apply();
      await apply(await createLoggedInUser(ctx));
      const [first] = await items(master.client);
      expect(await count(master.client)).toBe(2);

      expect((await player.client.post('/api/notifications/read', { ids: [first.id] })).status).toBe(200);
      expect(await count(master.client)).toBe(2);

      const res = await master.client.post('/api/notifications/read', { ids: [first.id] });
      expect(res.data()).toEqual({ count: 1 });
      await master.client.post('/api/notifications/read', {});
      expect(await count(master.client)).toBe(0);
    });

    it('анонім не має доступу', async () => {
      const anon = ctx.client();
      expect((await anon.get('/api/notifications')).status).toBe(401);
      expect((await anon.get('/api/notifications/unread-count')).status).toBe(401);
      expect((await anon.post('/api/notifications/read', {})).status).toBe(401);
    });
  });
});

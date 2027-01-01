import { GameApplicationStatus, GameStatus, UserRole, UserStatus } from '@prisma/client';
import {
  createApplication,
  createGame,
  createLoggedInUser,
  resetDatabase,
  TEST_PASSWORD,
} from './support/factories';
import { createTestApp, TestContext } from './support/test-app';
import type { TestClient } from './support/test-client';

type LoggedIn = Awaited<ReturnType<typeof createLoggedInUser>>;

const PAST = new Date('2020-01-01T17:00:00Z');
const FUTURE = new Date('2099-01-01T17:00:00Z');

describe('Безпечне видалення та історія заявок', () => {
  let ctx: TestContext;
  let master: LoggedIn;
  let player: LoggedIn;
  let other: LoggedIn;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.close();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.rateLimit.resetAll();
    master = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
    player = await createLoggedInUser(ctx);
    other = await createLoggedInUser(ctx);
  });

  const deleteAccount = (client: TestClient) =>
    client.post('/api/users/me/delete-account', { password: TEST_PASSWORD, confirmation: 'ВИДАЛИТИ' });
  const gameStatus = async (id: string) => (await ctx.prisma.game.findUniqueOrThrow({ where: { id } })).status;
  const appStatus = async (id: string) =>
    (await ctx.prisma.gameApplication.findUniqueOrThrow({ where: { id } })).status;
  const setGame = (id: string, data: { status?: GameStatus; startsAt?: Date }) =>
    ctx.prisma.game.update({ where: { id }, data });
  const eventTypes = async (where: object) =>
    (await ctx.prisma.gameEvent.findMany({ where, orderBy: { createdAt: 'asc' } })).map((e) => e.type);

  describe('гра', () => {
    it('без заявок видаляється, із заявкою (навіть відхиленою) — ні', async () => {
      const empty = await createGame(ctx.prisma, master.user.id);
      const used = await createGame(ctx.prisma, master.user.id);
      await createApplication(ctx.prisma, used.id, player.user.id, GameApplicationStatus.REJECTED);

      expect((await master.client.delete(`/api/games/${empty.id}`)).status).toBe(204);
      expect((await master.client.delete(`/api/games/${used.id}`)).status).toBe(409);
      expect(await ctx.prisma.game.count()).toBe(1);
      expect(await ctx.prisma.gameApplication.count()).toBe(1);
    });

    it('скасування закриває заявки без рішення і зберігає причину та склад', async () => {
      const game = await createGame(ctx.prisma, master.user.id);
      const pending = await createApplication(ctx.prisma, game.id, player.user.id);
      const approved = await createApplication(ctx.prisma, game.id, other.user.id, GameApplicationStatus.APPROVED);

      expect((await master.client.post(`/api/games/${game.id}/cancel`, { reason: ' Захворів ' })).status).toBe(200);

      expect(await gameStatus(game.id)).toBe(GameStatus.CANCELLED);
      expect(await appStatus(pending.id)).toBe(GameApplicationStatus.CLOSED);
      expect(await appStatus(approved.id)).toBe(GameApplicationStatus.APPROVED);
      expect(await ctx.prisma.notification.count({ where: { recipientId: player.user.id } })).toBe(1);
      expect(await ctx.prisma.notification.count({ where: { recipientId: other.user.id } })).toBe(1);

      const [mine] = (await player.client.get('/api/games/my/applications')).data<
        Array<{ status: string; game: { status: string; cancelReason: string } }>
      >();
      expect(mine).toMatchObject({ status: 'CLOSED', game: { status: 'CANCELLED', cancelReason: 'Захворів' } });
    });

    it('скасування остаточне, завершену гру скасувати не можна', async () => {
      const game = await createGame(ctx.prisma, master.user.id);
      const approved = await createApplication(ctx.prisma, game.id, player.user.id, GameApplicationStatus.APPROVED);
      await master.client.post(`/api/games/${game.id}/cancel`, {});

      expect((await master.client.patch(`/api/games/${game.id}`, { status: 'OPEN' })).status).toBe(409);
      expect((await master.client.patch(`/api/games/${game.id}`, { title: 'Інша назва' })).status).toBe(409);
      expect((await master.client.patch(`/api/games/${game.id}/applications/${approved.id}/remove`)).status).toBe(409);
      expect((await other.client.post(`/api/games/${game.id}/apply`, {})).status).toBe(404);

      const finished = await createGame(ctx.prisma, master.user.id, { status: GameStatus.FINISHED });
      expect((await master.client.post(`/api/games/${finished.id}/cancel`, {})).status).toBe(409);
    });

    it('форма не скасовує гру і не ховає гру із заявками в чернетки', async () => {
      const game = await createGame(ctx.prisma, master.user.id);
      expect((await master.client.patch(`/api/games/${game.id}`, { status: 'CANCELLED' })).status).toBe(400);
      expect((await master.client.patch(`/api/games/${game.id}`, { status: 'DRAFT' })).status).toBe(200);
      await setGame(game.id, { status: GameStatus.OPEN });
      await createApplication(ctx.prisma, game.id, player.user.id);
      expect((await master.client.patch(`/api/games/${game.id}`, { status: 'DRAFT' })).status).toBe(409);
      expect(await gameStatus(game.id)).toBe(GameStatus.OPEN);
    });

    it('надто довгу причину відхилено', async () => {
      const game = await createGame(ctx.prisma, master.user.id);
      expect((await master.client.post(`/api/games/${game.id}/cancel`, { reason: 'x'.repeat(501) })).status).toBe(400);
      expect(await gameStatus(game.id)).toBe(GameStatus.OPEN);
    });
  });

  describe('історія', () => {
    it('усі спроби з текстами й причинами бачать гравець і майстер, але не сторонні', async () => {
      const game = await createGame(ctx.prisma, master.user.id);
      const applied = await player.client.post(`/api/games/${game.id}/apply`, { message: 'Перша' });
      const url = `/api/games/${game.id}/applications/${applied.data<{ id: string }>().id}`;
      expect((await master.client.patch(`${url}/reject`, { reason: 'Немає місць' })).status).toBe(200);
      await player.client.post(`/api/games/${game.id}/apply`, { message: 'Друга' });
      await master.client.patch(`${url}/approve`);
      await master.client.patch(`${url}/remove`, { reason: 'Не з’явився' });

      const expected = [
        ['APPLICATION_SUBMITTED', 'Перша'],
        ['APPLICATION_REJECTED', 'Немає місць'],
        ['APPLICATION_SUBMITTED', 'Друга'],
        ['APPLICATION_APPROVED', null],
        ['PLAYER_REMOVED', 'Не з’явився'],
      ];
      type Row = { events: Array<{ type: string; note: string | null }> };
      const history = (rows: Row[]) => rows.map((r) => r.events.map((e) => [e.type, e.note]));

      expect(history((await player.client.get('/api/games/my/applications')).data<Row[]>())).toEqual([expected]);
      expect(history((await master.client.get(`/api/games/by-id/${game.id}/applications`)).data<Row[]>())).toEqual([expected]);
      expect((await other.client.get('/api/games/my/applications')).data<Row[]>()).toEqual([]);
      const stranger = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
      expect((await stranger.client.get(`/api/games/by-id/${game.id}/applications`)).status).toBe(403);
    });
  });

  describe('акаунт майстра', () => {
    it('майбутні ігри скасовано, зіграні цілі, порожні видалено; попередній перегляд каже те саме', async () => {
      const id = master.user.id;
      const upcoming = await createGame(ctx.prisma, id, { title: 'Майбутня' });
      const running = await createGame(ctx.prisma, id, { title: 'Триває', status: GameStatus.IN_PROGRESS });
      const played = await createGame(ctx.prisma, id, { title: 'Забули завершити' });
      const finished = await createGame(ctx.prisma, id, { status: GameStatus.FINISHED });
      const empty = await createGame(ctx.prisma, id);
      await setGame(upcoming.id, { startsAt: FUTURE });
      await setGame(running.id, { startsAt: PAST });
      await setGame(played.id, { startsAt: PAST });
      const pending = await createApplication(ctx.prisma, upcoming.id, player.user.id);
      const stale = await createApplication(ctx.prisma, played.id, player.user.id);
      for (const game of [upcoming, running, played, finished]) {
        await createApplication(ctx.prisma, game.id, other.user.id, GameApplicationStatus.APPROVED);
      }

      const preview = (await master.client.get('/api/users/me/deletion-preview')).data<{
        cancelledGames: Array<{ title: string; approvedCount: number; pendingCount: number }>;
      }>();
      expect(preview).toMatchObject({ deletedGameCount: 1, withdrawnApplicationCount: 0 });
      expect(preview.cancelledGames.map((g) => [g.title, g.approvedCount, g.pendingCount]).sort()).toEqual([
        ['Майбутня', 1, 1],
        ['Триває', 1, 0],
      ]);

      expect((await deleteAccount(master.client)).status).toBe(201);

      expect(await gameStatus(upcoming.id)).toBe(GameStatus.CANCELLED);
      expect(await gameStatus(running.id)).toBe(GameStatus.CANCELLED);
      expect(await gameStatus(played.id)).toBe(GameStatus.FINISHED);
      expect(await gameStatus(finished.id)).toBe(GameStatus.FINISHED);
      expect(await ctx.prisma.game.findUnique({ where: { id: empty.id } })).toBeNull();
      expect(await ctx.prisma.gameApplication.count()).toBe(6);
      expect(await appStatus(pending.id)).toBe(GameApplicationStatus.CLOSED);
      expect(await appStatus(stale.id)).toBe(GameApplicationStatus.CLOSED);

      // Про гру, яка вже відбулася, гравцям не пишемо.
      expect(await ctx.prisma.notification.count({ where: { recipientId: player.user.id } })).toBe(1);
      expect(await ctx.prisma.notification.count({ where: { recipientId: other.user.id } })).toBe(2);

      const page = (await ctx.client().get(`/api/games/${finished.slug}`)).data<{ master: object }>();
      expect(page.master).toEqual({
        id: master.user.id,
        displayName: 'Видалений користувач',
        avatarUrl: null,
        noProfile: true,
      });
    });

    it('персональних даних не лишається, вхід закрито, пошта вільна', async () => {
      const { id, email, displayName } = player.user;
      const game = await createGame(ctx.prisma, master.user.id);
      await player.client.patch('/api/users/me', { bio: 'Моя біографія', avatarUrl: '/uploads/images/a.png' });
      await player.client.post(`/api/games/${game.id}/apply`, { message: 'Мій телефон 123' });

      expect((await deleteAccount(player.client)).status).toBe(201);

      const stored = await ctx.prisma.user.findUniqueOrThrow({ where: { id } });
      expect(stored).toMatchObject({ status: UserStatus.DELETED, avatarUrl: null, bio: null, passwordHash: '!' });
      const dump = JSON.stringify([
        stored,
        await ctx.prisma.gameApplication.findMany(),
        await ctx.prisma.gameEvent.findMany(),
        await ctx.prisma.notification.findMany(),
      ]);
      for (const secret of [email, displayName, 'Мій телефон 123', 'Моя біографія']) expect(dump).not.toContain(secret);
      expect(await ctx.prisma.session.count({ where: { userId: id } })).toBe(0);

      expect((await player.client.get('/api/auth/me')).status).toBe(401);
      expect((await ctx.client().get(`/api/users/${id}`)).status).toBe(404);
      const login = () => ctx.client().post('/api/auth/login', { email, password: TEST_PASSWORD });
      expect((await login()).status).toBe(401);
      await ctx.client().post('/api/auth/register', { email, password: TEST_PASSWORD, displayName: 'Новий' });
      expect((await login()).status).toBe(200);

      const admin = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
      expect((await admin.client.get('/api/users')).raw).not.toContain(id);
      expect((await admin.client.patch(`/api/users/${id}/role`, { role: 'ADMIN' })).status).toBe(404);
    });
  });

  describe('акаунт гравця', () => {
    it('звільняє місце в майбутній грі, лишається в складі зіграної', async () => {
      const upcoming = await createGame(ctx.prisma, master.user.id, { maxPlayers: 1, status: GameStatus.FULL });
      const finished = await createGame(ctx.prisma, master.user.id, { status: GameStatus.FINISHED });
      const seat = await createApplication(ctx.prisma, upcoming.id, player.user.id, GameApplicationStatus.APPROVED);
      const played = await createApplication(ctx.prisma, finished.id, player.user.id, GameApplicationStatus.APPROVED);

      expect((await player.client.get('/api/users/me/deletion-preview')).data()).toEqual({
        cancelledGames: [],
        deletedGameCount: 0,
        withdrawnApplicationCount: 1,
      });
      expect((await deleteAccount(player.client)).status).toBe(201);

      expect(await appStatus(seat.id)).toBe(GameApplicationStatus.CANCELLED);
      expect(await gameStatus(upcoming.id)).toBe(GameStatus.OPEN);
      expect(await appStatus(played.id)).toBe(GameApplicationStatus.APPROVED);
      expect(await eventTypes({ applicationId: seat.id })).toEqual(['APPLICATION_WITHDRAWN']);
      expect(await ctx.prisma.notification.count({ where: { recipientId: master.user.id } })).toBe(1);
    });
  });

  it('база сама не дає каскадно стерти ігри та заявки', async () => {
    const game = await createGame(ctx.prisma, master.user.id);
    await createApplication(ctx.prisma, game.id, player.user.id);
    await expect(ctx.prisma.game.delete({ where: { id: game.id } })).rejects.toThrow();
    await expect(ctx.prisma.user.delete({ where: { id: master.user.id } })).rejects.toThrow();
    await expect(ctx.prisma.user.delete({ where: { id: player.user.id } })).rejects.toThrow();
  });

  describe('одночасні дії', () => {
    const ROUNDS = 6;

    it('подання і видалення гри: заявка або відмова, але не втрата заявки', async () => {
      for (let i = 0; i < ROUNDS; i += 1) {
        const game = await createGame(ctx.prisma, master.user.id);
        ctx.rateLimit.resetAll();
        const [applied, removed] = await Promise.all([
          player.client.post(`/api/games/${game.id}/apply`, {}),
          master.client.delete(`/api/games/${game.id}`),
        ]);
        expect([[201, 409], [404, 204]]).toContainEqual([applied.status, removed.status]);
        expect(await ctx.prisma.game.count({ where: { id: game.id } })).toBe(applied.status === 201 ? 1 : 0);
      }
    });

    it('схвалення і скасування гри: заявка не лишається без рішення', async () => {
      for (let i = 0; i < ROUNDS; i += 1) {
        const game = await createGame(ctx.prisma, master.user.id);
        const app = await createApplication(ctx.prisma, game.id, player.user.id);
        const [approved, cancelled] = await Promise.all([
          master.client.patch(`/api/games/${game.id}/applications/${app.id}/approve`),
          master.client.post(`/api/games/${game.id}/cancel`, {}),
        ]);
        expect(cancelled.status).toBe(200);
        expect(await appStatus(app.id)).toBe(approved.status === 200 ? 'APPROVED' : 'CLOSED');
        expect(await eventTypes({ applicationId: app.id })).toHaveLength(1);
      }
    });

    it('видалення майстра разом із поданням, схваленням і створенням гри не дає помилок сервера', async () => {
      for (let i = 0; i < ROUNDS; i += 1) {
        const gm = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
        const game = await createGame(ctx.prisma, gm.user.id);
        const app = await createApplication(ctx.prisma, game.id, other.user.id);
        ctx.rateLimit.resetAll();
        const [deleted, ...rest] = await Promise.all([
          deleteAccount(gm.client),
          player.client.post(`/api/games/${game.id}/apply`, {}),
          gm.client.patch(`/api/games/${game.id}/applications/${app.id}/approve`),
          gm.client.post('/api/games', { title: 'Остання гра', description: 'Створена під час видалення' }),
        ]);
        expect(deleted.status).toBe(201);
        for (const res of rest) expect(res.status).toBeLessThan(500);
        expect(await ctx.prisma.game.count({ where: { masterId: gm.user.id, status: { not: 'CANCELLED' } } })).toBe(0);
        expect(await ctx.prisma.gameApplication.count({ where: { gameId: game.id, status: 'PENDING' } })).toBe(0);
      }
    });

    it('майстер і гравець його гри видаляються одночасно', async () => {
      for (let i = 0; i < ROUNDS; i += 1) {
        const gm = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
        const gamer = await createLoggedInUser(ctx);
        const game = await createGame(ctx.prisma, gm.user.id);
        await createApplication(ctx.prisma, game.id, gamer.user.id, GameApplicationStatus.APPROVED);
        const results = await Promise.all([deleteAccount(gm.client), deleteAccount(gamer.client)]);
        expect(results.map((r) => r.status)).toEqual([201, 201]);
      }
    });

    it('з двох останніх адміністраторів лишається один', async () => {
      const a = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
      const b = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
      const results = await Promise.all([deleteAccount(a.client), deleteAccount(b.client)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    });
  });

});

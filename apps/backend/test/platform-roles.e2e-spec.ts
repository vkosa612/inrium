import { GameApplicationStatus, GameStatus, UserRole, UserStatus } from '@prisma/client';
import { grantAdmin } from '../scripts/grant-admin';
import {
  createApplication,
  createGame,
  createLoggedInUser,
  createUser,
  resetDatabase,
  TEST_PASSWORD,
} from './support/factories';
import { createTestApp, TestContext } from './support/test-app';
import type { TestClient } from './support/test-client';

type LoggedIn = Awaited<ReturnType<typeof createLoggedInUser>>;

describe('Ролі, права та журнал дій', () => {
  let ctx: TestContext;
  let admin: LoggedIn;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.close();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.rateLimit.resetAll();
    admin = await createLoggedInUser(ctx, { role: UserRole.ADMIN, displayName: 'Адмін' });
  });

  const setRole = (client: TestClient, id: string, role: string) => client.patch(`/api/users/${id}/role`, { role });
  const setRights = (client: TestClient, id: string, body: object) => client.patch(`/api/users/${id}/rights`, body);
  const deleteAccount = (client: TestClient) =>
    client.post('/api/users/me/delete-account', { password: TEST_PASSWORD, confirmation: 'ВИДАЛИТИ' });
  const activeAdmins = () => ctx.prisma.user.count({ where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE } });
  const user = (id: string) => ctx.prisma.user.findUniqueOrThrow({ where: { id } });
  const log = () => ctx.prisma.adminAction.findMany({ orderBy: { createdAt: 'asc' } });

  describe('адміністратор завжди лишається', () => {
    it('власну роль і права змінити не можна', async () => {
      expect((await setRole(admin.client, admin.user.id, 'PLAYER')).status).toBe(403);
      expect((await setRights(admin.client, admin.user.id, { isModerator: true })).status).toBe(403);
      expect((await user(admin.user.id)).role).toBe(UserRole.ADMIN);
      expect(await log()).toHaveLength(0);
    });

    it('двоє адмінів одночасно знімають роль одне з одного: один лишається', async () => {
      const second = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
      const results = await Promise.all([
        setRole(admin.client, second.user.id, 'PLAYER'),
        setRole(second.client, admin.user.id, 'PLAYER'),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 403]);
      expect(await activeAdmins()).toBe(1);
    });

    it('зняття ролі й видалення акаунта одночасно не лишають сайт без адміна', async () => {
      const second = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
      await Promise.all([setRole(admin.client, second.user.id, 'PLAYER'), deleteAccount(admin.client)]);
      expect(await activeAdmins()).toBeGreaterThanOrEqual(1);
    });
  });

  describe('право модератора', () => {
    it('додається до будь-якої ролі, не змінюючи її, і видно самій людині', async () => {
      const master = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
      expect((await setRights(admin.client, master.user.id, { isModerator: true })).status).toBe(200);
      expect((await master.client.get('/api/auth/me')).data()).toMatchObject({ role: 'GAME_MASTER', isModerator: true });
      expect((await setRights(admin.client, master.user.id, { isModerator: false })).status).toBe(200);
      expect((await user(master.user.id)).isModerator).toBe(false);
      expect((await log()).map((a) => a.type)).toEqual(['MODERATOR_GRANTED', 'MODERATOR_REVOKED']);
    });

    it('порожній запит відхилено, право зникає разом з акаунтом', async () => {
      const player = await createLoggedInUser(ctx);
      expect((await setRights(admin.client, player.user.id, {})).status).toBe(400);
      await setRights(admin.client, player.user.id, { isModerator: true });
      expect((await deleteAccount(player.client)).status).toBe(201);
      expect((await user(player.user.id)).isModerator).toBe(false);
      expect((await setRights(admin.client, player.user.id, { isModerator: true })).status).toBe(404);
    });
  });

  describe('журнал', () => {
    it('зміна ролі дає один запис, повтор без змін жодного', async () => {
      const player = await createUser(ctx.prisma);
      await setRole(admin.client, player.id, 'EDITOR');
      await setRole(admin.client, player.id, 'EDITOR');
      expect(await log()).toMatchObject([
        {
          type: 'ROLE_CHANGED', actorId: admin.user.id, targetType: 'USER', targetId: player.id,
          before: { role: 'PLAYER' }, after: { role: 'EDITOR' },
        },
      ]);
    });

    it('дії адміна з чужою грою записано, майстра зі своєю ні', async () => {
      const master = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
      const player = await createUser(ctx.prisma);
      const other = await createUser(ctx.prisma);
      const game = await createGame(ctx.prisma, master.user.id, { title: 'Стара назва' });
      const app = await createApplication(ctx.prisma, game.id, player.id);
      const rejected = await createApplication(ctx.prisma, game.id, other.id);
      const empty = await createGame(ctx.prisma, master.user.id);
      const own = await createGame(ctx.prisma, admin.user.id);

      await master.client.patch(`/api/games/${game.id}`, { maxPlayers: 5 });
      await admin.client.patch(`/api/games/${own.id}`, { title: 'Власна гра адміна' });
      expect(await log()).toHaveLength(0);

      const url = `/api/games/${game.id}`;
      expect((await admin.client.patch(url, { title: 'Нова назва' })).status).toBe(200);
      expect((await admin.client.patch(url, { title: 'Нова назва' })).status).toBe(200);
      expect((await admin.client.patch(`${url}/applications/${app.id}/approve`)).status).toBe(200);
      expect((await admin.client.patch(`${url}/applications/${app.id}/remove`, { reason: 'Прохання гравця' })).status).toBe(200);
      expect((await admin.client.patch(`${url}/applications/${rejected.id}/reject`)).status).toBe(200);
      expect((await admin.client.post(`${url}/cancel`, { reason: 'Дубль' })).status).toBe(200);
      expect((await admin.client.post(`${url}/cancel`, {})).status).toBe(409);
      expect((await admin.client.delete(`/api/games/${empty.id}`)).status).toBe(204);

      const actions = await log();
      expect(actions.map((a) => a.type)).toEqual([
        'GAME_EDITED', 'APPLICATION_APPROVED', 'PLAYER_REMOVED', 'APPLICATION_REJECTED', 'GAME_CANCELLED', 'GAME_DELETED',
      ]);
      expect(actions[0]).toMatchObject({ before: { title: 'Стара назва' }, after: { title: 'Нова назва' }, targetTitle: 'Нова назва' });
      expect(actions[2]).toMatchObject({ reason: 'Прохання гравця', after: { userId: player.id } });
      expect(actions[4]).toMatchObject({ reason: 'Дубль', targetType: 'GAME', targetId: game.id });
    });

    it('читає лише адмін, є пошук за людиною та фільтр за дією', async () => {
      const anna = await createLoggedInUser(ctx, { displayName: 'Анна', role: UserRole.EDITOR });
      const borys = await createUser(ctx.prisma, { displayName: 'Борис' });
      await setRole(admin.client, borys.id, 'EDITOR');
      await setRights(admin.client, anna.user.id, { isModerator: true });

      expect((await anna.client.get('/api/admin/actions')).status).toBe(403);
      type Page = { items: Array<{ type: string; actor: { displayName: string } | null; target: { name: string } }>; total: number };
      const read = async (qs = '') => (await admin.client.get(`/api/admin/actions${qs}`)).data<Page>();

      expect(await read()).toMatchObject({
        total: 2,
        items: [
          { type: 'MODERATOR_GRANTED', actor: { displayName: 'Адмін' }, target: { name: 'Анна' } },
          { type: 'ROLE_CHANGED', target: { name: 'Борис' } },
        ],
      });
      expect((await read(`?search=${encodeURIComponent('Борис')}`)).items).toHaveLength(1);
      expect((await read(`?search=${encodeURIComponent('Адмін')}`)).items).toHaveLength(2);
      expect((await read('?type=MODERATOR_GRANTED')).total).toBe(1);
      expect((await admin.client.get('/api/admin/actions?type=NOPE')).status).toBe(400);
    });
  });

  describe('майстер, у якого забрали роль', () => {
    it('керує вже опублікованими іграми, але не створює й не публікує нових', async () => {
      const master = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
      const player = await createUser(ctx.prisma);
      const game = await createGame(ctx.prisma, master.user.id);
      const draft = await createGame(ctx.prisma, master.user.id, { status: GameStatus.DRAFT });
      const app = await createApplication(ctx.prisma, game.id, player.id);
      await setRole(admin.client, master.user.id, 'PLAYER');

      const mine = await master.client.get('/api/games/my/games');
      expect(mine.status).toBe(200);
      expect(mine.data<unknown[]>()).toHaveLength(2);
      expect((await master.client.get('/api/auth/me')).data()).toMatchObject({ hasGames: true });
      expect((await master.client.patch(`/api/games/${game.id}/applications/${app.id}/approve`)).status).toBe(200);
      expect((await master.client.patch(`/api/games/${game.id}`, { status: 'FINISHED' })).status).toBe(200);
      expect((await ctx.prisma.gameApplication.findUniqueOrThrow({ where: { id: app.id } })).status).toBe(GameApplicationStatus.APPROVED);

      expect((await master.client.patch(`/api/games/${draft.id}`, { title: 'Правка чернетки' })).status).toBe(200);
      expect((await master.client.patch(`/api/games/${draft.id}`, { status: 'OPEN' })).status).toBe(403);
      expect((await master.client.post('/api/games', { title: 'Нова гра', description: 'Опис нової гри для тесту' })).status).toBe(403);
    });
  });

  describe('аварійна команда', () => {
    it('видає роль за поштою і пише це в журнал від імені системи', async () => {
      const player = await createUser(ctx.prisma, { email: 'rescue@example.test' });
      expect(await grantAdmin(ctx.prisma, ' Rescue@Example.test ', false)).toContain('Dry-run');
      expect((await user(player.id)).role).toBe(UserRole.PLAYER);
      await grantAdmin(ctx.prisma, ' Rescue@Example.test ', true);
      expect((await user(player.id)).role).toBe(UserRole.ADMIN);
      expect(await log()).toMatchObject([{ type: 'ROLE_CHANGED', actorId: null, targetId: player.id, after: { role: 'ADMIN' } }]);
    });

    it('відмовляє для невідомого чи неактивного акаунта', async () => {
      await createUser(ctx.prisma, { email: 'blocked@example.test', status: UserStatus.BLOCKED });
      await expect(grantAdmin(ctx.prisma, 'nobody@example.test', true)).rejects.toThrow();
      await expect(grantAdmin(ctx.prisma, 'blocked@example.test', true)).rejects.toThrow();
    });
  });
});

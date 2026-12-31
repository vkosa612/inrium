import { GameApplicationStatus as App, GameStatus, UserRole } from '@prisma/client';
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

describe('Скарги та видалення ігор модератором', () => {
  let ctx: TestContext;
  let master: LoggedIn;
  let moderator: LoggedIn;
  let player: LoggedIn;
  let game: { id: string; slug: string };

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.close();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.rateLimit.resetAll();
    master = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER, displayName: 'Майстер' });
    moderator = await createLoggedInUser(ctx, { isModerator: true });
    player = await createLoggedInUser(ctx, { displayName: 'Скаржник' });
    game = await createGame(ctx.prisma, master.user.id, { title: 'Погана гра', description: 'Текст до правки в описі гри.' });
    await ctx.prisma.game.update({ where: { id: game.id }, data: { startsAt: FUTURE } });
  });

  const report = (who: LoggedIn, body: object = {}) =>
    who.client.post('/api/reports', { targetType: 'GAME', targetId: game.id, reason: 'SPAM', ...body });
  const reportUser = (who: LoggedIn, id: string, body: object = {}) => report(who, { targetType: 'USER', targetId: id, ...body });
  type Group = {
    targetType: string; targetId: string; owner: { displayName: string };
    current: { title: string } | null;
    reports: Array<{ comment: string | null; reporter: { displayName: string }; snapshot: { title: string; text: string } | null }>;
  };
  const queue = async (who = moderator) =>
    (await who.client.get('/api/moderation/reports')).data<{ items: Group[]; total: number }>();
  const resolve = (accepted: boolean, body: object = {}, who = moderator) =>
    who.client.post('/api/moderation/reports/resolve', { targetType: 'GAME', targetId: game.id, accepted, ...body });
  const takeDown = (id = game.id, reason: string | null = 'Реклама казино', who = moderator) =>
    who.client.post(`/api/moderation/games/${id}/remove`, { reason });
  const actions = async () => (await ctx.prisma.adminAction.findMany({ orderBy: { createdAt: 'asc' } })).map((a) => a.type);

  describe('подання', () => {
    it('лише після входу, не на своє, одна відкрита скарга на об’єкт', async () => {
      expect((await ctx.client().post('/api/reports', { targetType: 'GAME', targetId: game.id, reason: 'SPAM' })).status).toBe(401);
      expect((await report(master)).status).toBe(409);
      expect((await reportUser(player, player.user.id)).status).toBe(409);
      const both = await Promise.all([report(player), report(player)]);
      expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
      expect((await reportUser(player, master.user.id)).status).toBe(201);
      await resolve(false);
      expect((await report(player)).status).toBe(201);
    });

    it('«інше» потребує пояснення, довгий текст і невидимий об’єкт відхилено', async () => {
      expect((await report(player, { reason: 'OTHER', comment: '  ' })).status).toBe(400);
      expect((await report(player, { reason: 'OTHER', comment: 'Дивний опис' })).status).toBe(201);
      expect((await reportUser(player, master.user.id, { comment: 'x'.repeat(1001) })).status).toBe(400);
      expect((await report(player, { reason: 'NOPE' })).status).toBe(400);
      ctx.rateLimit.resetAll();
      const draft = await createGame(ctx.prisma, master.user.id, { status: GameStatus.DRAFT });
      expect((await report(player, { targetId: draft.id })).status).toBe(404);
      expect((await reportUser(player, 'nobody')).status).toBe(404);
    });
  });

  describe('розгляд', () => {
    it('скарги на один об’єкт разом, із текстом на момент скарги', async () => {
      const other = await createLoggedInUser(ctx);
      await report(player, { comment: 'Реклама' });
      await master.client.patch(`/api/games/${game.id}`, { title: 'Чиста гра' });
      await report(other);
      const { items, total } = await queue();
      expect(total).toBe(1);
      expect(items[0]).toMatchObject({ targetId: game.id, owner: { displayName: 'Майстер' }, current: { title: 'Чиста гра' } });
      expect(items[0].reports.map((r) => r.snapshot?.title)).toEqual(['Погана гра', 'Чиста гра']);
      expect(items[0].reports[0]).toMatchObject({ comment: 'Реклама', reporter: { displayName: 'Скаржник' } });

      expect((await moderator.client.get('/api/moderation/summary')).data()).toMatchObject({ reports: 1 });
      expect((await resolve(false)).status).toBe(200);
      expect((await queue()).total).toBe(0);
      expect((await resolve(true)).status).toBe(409);
      expect(await actions()).toEqual(['REPORT_REJECTED']);
      expect(await ctx.prisma.report.count({ where: { status: 'REJECTED', resolvedById: moderator.user.id } })).toBe(2);
    });

    it('хто поскаржився, бачать лише модератори й адміни', async () => {
      await report(player);
      expect((await master.client.get('/api/moderation/reports')).status).toBe(403);
      expect((await player.client.get('/api/moderation/reports')).status).toBe(403);
      expect((await resolve(true, {}, master)).status).toBe(403);
      expect((await takeDown(game.id, 'Причина', player)).status).toBe(403);
    });

    it('скарги на себе чи свою гру модератор не бачить і не вирішує', async () => {
      const own = await createGame(ctx.prisma, moderator.user.id);
      await report(player, { targetId: own.id });
      await reportUser(player, moderator.user.id);
      expect((await queue()).total).toBe(0);
      expect((await moderator.client.get('/api/moderation/summary')).data()).toMatchObject({ reports: 0 });
      expect((await resolve(false, { targetId: own.id })).status).toBe(403);
      expect((await takeDown(own.id)).status).toBe(403);
      const admin = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
      expect((await queue(admin)).total).toBe(2);
    });

    it('майстер стер гру: скарга лишається зі знімком', async () => {
      await report(player);
      expect((await master.client.delete(`/api/games/${game.id}`)).status).toBe(204);
      expect((await queue()).items[0]).toMatchObject({ current: null, reports: [{ snapshot: { title: 'Погана гра' } }] });
      expect((await resolve(true)).status).toBe(200);
    });

    it('блокування людини закриває скарги на неї', async () => {
      const admin = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
      await reportUser(player, master.user.id);
      await admin.client.post(`/api/users/${master.user.id}/block`, { reason: 'Образи' });
      expect((await queue()).total).toBe(0);
      expect(await ctx.prisma.report.count({ where: { status: 'ACCEPTED' } })).toBe(1);
      expect(await actions()).toEqual(['USER_BLOCKED']);
    });

    it('після видалення акаунта тексти скаржника і знімок його профілю стерто', async () => {
      await report(player, { comment: 'Особистий текст' });
      await ctx.prisma.user.update({ where: { id: player.user.id }, data: { bio: 'Моя біографія' } });
      await reportUser(master, player.user.id);
      await player.client.post('/api/users/me/delete-account', { password: TEST_PASSWORD, confirmation: 'ВИДАЛИТИ' });
      expect(await ctx.prisma.report.count()).toBe(2);
      expect((await moderator.client.get('/api/moderation/reports')).raw).not.toMatch(/Особистий текст|Моя біографія|Скаржник/);
    });
  });

  describe('видалення гри', () => {
    it('гра зникає з сайту, гравці дізнаються про скасування без причини, майстер із причиною', async () => {
      await createApplication(ctx.prisma, game.id, player.user.id, App.APPROVED);
      await report(player);
      expect((await takeDown(game.id, null)).status).toBe(400);
      expect((await takeDown()).status).toBe(200);
      expect((await takeDown()).status).toBe(409);

      const anon = ctx.client();
      expect((await anon.get(`/api/games/${game.slug}`)).status).toBe(404);
      for (const url of ['/api/games', '/api/home', '/api/sitemap']) expect((await anon.get(url)).raw).not.toContain(game.slug);

      const seen = await player.client.get('/api/notifications');
      expect(seen.data<{ items: Array<{ type: string }> }>().items.map((n) => n.type)).toEqual(['GAME_CANCELLED']);
      expect(seen.raw + (await player.client.get('/api/games/my/applications')).raw).not.toContain('казино');
      expect((await master.client.get('/api/notifications')).data<{ items: object[] }>().items).toMatchObject([
        { type: 'GAME_REMOVED', reason: 'Реклама казино', url: '/my/games' },
      ]);
      expect((await master.client.get('/api/games/my/games')).data()).toMatchObject([
        { id: game.id, status: 'CANCELLED', removedReason: 'Реклама казино' },
      ]);
      expect((await queue()).total).toBe(0);
      expect(await actions()).toEqual(['GAME_REMOVED']);
    });

    it('проведена гра теж зникає, лишається в базі, не рахується і не повертається майстром', async () => {
      const played = await createGame(ctx.prisma, master.user.id, { status: GameStatus.FINISHED });
      await ctx.prisma.game.update({ where: { id: played.id }, data: { startsAt: PAST } });
      const seat = await createApplication(ctx.prisma, played.id, player.user.id, App.APPROVED);
      const conducted = async () => (await master.client.get('/api/games/my/publishing')).data<{ conducted: number }>().conducted;
      expect(await conducted()).toBe(1);

      expect((await takeDown(played.id)).status).toBe(200);
      expect(await conducted()).toBe(0);
      expect((await player.client.get('/api/notifications')).data()).toMatchObject({ total: 0 });
      expect((await player.client.get('/api/games/my/applications')).data()).toMatchObject([
        { game: { status: 'FINISHED', hasPage: false } },
      ]);
      const url = `/api/games/${played.id}`;
      expect((await master.client.patch(url, { status: 'OPEN' })).status).toBe(409);
      expect((await master.client.patch(`${url}/applications/${seat.id}/remove`)).status).toBe(409);
      expect(await ctx.prisma.game.count({ where: { id: played.id } })).toBe(1);

      expect((await takeDown()).status).toBe(200);
      expect((await master.client.delete(`/api/games/${game.id}`)).status).toBe(409);
      const draft = await createGame(ctx.prisma, master.user.id, { status: GameStatus.DRAFT });
      expect((await takeDown(draft.id)).status).toBe(409);
    });
  });

  it('адмін шукає серед усіх ігор, а «Мої ігри» показують лише власні', async () => {
    const admin = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
    const own = await createGame(ctx.prisma, admin.user.id);
    const draft = await createGame(ctx.prisma, (await createUser(ctx.prisma)).id, { status: GameStatus.DRAFT, title: 'Чужа чернетка' });
    const ids = async (url: string) => (await admin.client.get(url)).data<{ items: Array<{ id: string }> }>().items.map((g) => g.id);
    expect((await ids('/api/admin/games')).sort()).toEqual([game.id, own.id, draft.id].sort());
    expect(await ids(`/api/admin/games?search=${encodeURIComponent('чернетка')}`)).toEqual([draft.id]);
    expect(await ids(`/api/admin/games?search=${encodeURIComponent('Майстер')}`)).toEqual([game.id]);
    expect(await ids('/api/admin/games?status=DRAFT')).toEqual([draft.id]);
    expect((await admin.client.get('/api/games/my/games')).data<Array<{ id: string }>>().map((g) => g.id)).toEqual([own.id]);
    expect((await moderator.client.get('/api/admin/games')).status).toBe(403);
  });
});

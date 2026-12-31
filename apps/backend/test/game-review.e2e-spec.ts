import { GameApplicationStatus as App, GameReviewStatus, GameStatus, UserRole } from '@prisma/client';
import {
  createApplication,
  createGame,
  createLoggedInUser,
  createUser,
  resetDatabase,
} from './support/factories';
import { createTestApp, TestContext } from './support/test-app';
import type { TestClient } from './support/test-client';

type LoggedIn = Awaited<ReturnType<typeof createLoggedInUser>>;

const PAST = new Date('2020-01-01T17:00:00Z');
const FUTURE = '2099-01-01T17:00:00.000Z';

describe('Перевірка перших ігор', () => {
  let ctx: TestContext;
  let master: LoggedIn;
  let moderator: LoggedIn;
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
    master = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
    moderator = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER, isModerator: true });
    player = await createLoggedInUser(ctx);
  });

  type Created = { id: string; slug: string; status: string; reviewStatus: string | null };
  const publish = async (client: TestClient, extra: object = {}) => {
    const res = await client.post('/api/games', {
      title: 'Прокляття Страда', description: 'Готична пригода для чотирьох гравців.', status: 'OPEN', ...extra,
    });
    expect(res.status).toBe(201);
    return res.data<Created>();
  };
  const row = (id: string) => ctx.prisma.game.findUniqueOrThrow({ where: { id } });
  const approve = async (id: string, by = moderator) =>
    by.client.post(`/api/moderation/games/${id}/approve`, { updatedAt: (await row(id)).updatedAt.toISOString() });
  const sendBack = (id: string, reason = 'Додайте опис правил') =>
    moderator.client.post(`/api/moderation/games/${id}/return`, { reason });
  const queue = async () =>
    (await moderator.client.get('/api/moderation/games')).data<{ items: Array<{ id: string; reviewStatus: string; changedAfterReview: boolean }> }>().items;
  const conducted = async (masterId: string, count: number) => {
    for (let i = 0; i < count; i += 1) {
      const game = await createGame(ctx.prisma, masterId, { status: GameStatus.FINISHED });
      await ctx.prisma.game.update({ where: { id: game.id }, data: { startsAt: PAST } });
      await createApplication(ctx.prisma, game.id, player.user.id, App.APPROVED);
    }
  };

  it('гра нового майстра чекає перевірки: її немає ніде на сайті й на неї не можна подати заявку', async () => {
    const game = await publish(master.client);
    expect(game).toMatchObject({ status: 'OPEN', reviewStatus: 'PENDING' });

    const anon = ctx.client();
    expect((await anon.get(`/api/games/${game.slug}`)).status).toBe(404);
    for (const url of ['/api/games', '/api/games?status=OPEN', '/api/home', '/api/sitemap']) {
      const res = await anon.get(url);
      expect(res.status).toBe(200);
      expect(res.raw).not.toContain(game.slug);
    }
    expect((await player.client.post(`/api/games/${game.id}/apply`, {})).status).toBe(404);
    expect((await master.client.get('/api/games/my/games')).data()).toMatchObject([{ id: game.id, reviewStatus: 'PENDING' }]);
    expect((await queue()).map((g) => g.id)).toEqual([game.id]);
  });

  it('після схвалення гра на сайті, майстер отримує сповіщення, у журналі один запис', async () => {
    const game = await publish(master.client);
    expect((await approve(game.id)).status).toBe(200);
    expect((await ctx.client().get(`/api/games/${game.slug}`)).status).toBe(200);
    expect((await player.client.post(`/api/games/${game.id}/apply`, {})).status).toBe(201);
    expect((await approve(game.id)).status).toBe(409);
    expect(await queue()).toHaveLength(0);

    const feed = (await master.client.get('/api/notifications')).data<{ items: Array<{ type: string; url: string }> }>();
    expect(feed.items.find((n) => n.type === 'GAME_APPROVED')).toMatchObject({ url: `/games/${game.slug}` });
    expect(await ctx.prisma.adminAction.findMany()).toMatchObject([
      { type: 'GAME_APPROVED', actorId: moderator.user.id, targetId: game.id },
    ]);
  });

  it('повернену гру майстер бачить із причиною, виправляє і надсилає знову', async () => {
    const game = await publish(master.client);
    expect((await sendBack(game.id, ' ')).status).toBe(400);
    expect((await sendBack(game.id)).status).toBe(200);
    const url = `/api/games/by-id/${game.id}`;
    expect((await master.client.get(url)).data()).toMatchObject({
      status: 'DRAFT', reviewStatus: 'RETURNED', reviewReason: 'Додайте опис правил',
    });
    expect((await master.client.get('/api/notifications')).data()).toMatchObject({
      items: [{ type: 'GAME_RETURNED', reason: 'Додайте опис правил', url: `/my/games/${game.id}/edit` }],
    });
    expect((await master.client.patch(`/api/games/${game.id}`, { description: 'Новий опис із правилами гри.' })).status).toBe(200);
    expect(await queue()).toHaveLength(0);
    expect((await master.client.patch(`/api/games/${game.id}`, { status: 'OPEN' })).data()).toMatchObject({ reviewStatus: 'PENDING' });
    expect(await row(game.id)).toMatchObject({ reviewStatus: 'PENDING', reviewReason: null });
    expect((await approve(game.id)).status).toBe(200);
  });

  it('обійти перевірку не можна: ні чернеткою, ні іншим статусом, ні власним полем', async () => {
    const draft = await publish(master.client, { status: 'DRAFT', title: 'Чернетка гри' });
    expect(draft.reviewStatus).toBeNull();
    await master.client.patch(`/api/games/${draft.id}`, { status: 'FULL' });
    expect((await row(draft.id)).reviewStatus).toBe('PENDING');
    await master.client.patch(`/api/games/${draft.id}`, { status: 'OPEN' });
    expect((await ctx.client().get(`/api/games/${draft.slug}`)).status).toBe(404);
    expect((await master.client.patch(`/api/games/${draft.id}`, { reviewStatus: 'APPROVED' })).status).toBe(400);

    const finished = await publish(master.client, { status: 'FINISHED', title: 'Одразу завершена' });
    expect((await ctx.client().get(`/api/games/${finished.slug}`)).status).toBe(404);

    // Схвалена гра, повернута в чернетки, публікується через перевірку знову.
    await approve(draft.id);
    await master.client.patch(`/api/games/${draft.id}`, { status: 'DRAFT' });
    await master.client.patch(`/api/games/${draft.id}`, { status: 'OPEN' });
    expect((await row(draft.id)).reviewStatus).toBe('PENDING');
  });

  it('після третьої проведеної гри публікує одразу; порожні, скасовані й непройдені не рахуються', async () => {
    await conducted(master.user.id, 2);
    const empty = await createGame(ctx.prisma, master.user.id, { status: GameStatus.FINISHED });
    const cancelled = await createGame(ctx.prisma, master.user.id, { status: GameStatus.CANCELLED });
    const upcoming = await createGame(ctx.prisma, master.user.id, { status: GameStatus.OPEN });
    const unchecked = await createGame(ctx.prisma, master.user.id, { status: GameStatus.FINISHED, reviewStatus: GameReviewStatus.PENDING });
    await ctx.prisma.game.updateMany({ where: { id: { in: [empty.id, cancelled.id, unchecked.id] } }, data: { startsAt: PAST } });
    await ctx.prisma.game.update({ where: { id: upcoming.id }, data: { startsAt: new Date(FUTURE) } });
    for (const game of [cancelled, upcoming, unchecked]) await createApplication(ctx.prisma, game.id, player.user.id, App.APPROVED);

    expect((await master.client.get('/api/games/my/publishing')).data()).toEqual({ needsReview: true, conducted: 2, required: 3 });
    expect((await publish(master.client)).reviewStatus).toBe('PENDING');

    await conducted(master.user.id, 1);
    expect((await master.client.get('/api/games/my/publishing')).data()).toMatchObject({ needsReview: false, conducted: 3 });
    const game = await publish(master.client, { title: 'Четверта гра' });
    expect(game.reviewStatus).toBe('APPROVED');
    expect((await ctx.client().get(`/api/games/${game.slug}`)).status).toBe(200);
  });

  it('гра адміна виходить одразу', async () => {
    const admin = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
    expect((await publish(admin.client)).reviewStatus).toBe('APPROVED');
  });

  it('правка тексту схваленої гри новачка лишає її на сайті й повертає в чергу', async () => {
    const game = await publish(master.client);
    await approve(game.id);
    await master.client.patch(`/api/games/${game.id}`, { maxPlayers: 6 });
    expect(await queue()).toHaveLength(0);
    await master.client.patch(`/api/games/${game.id}`, { description: 'Зовсім інший текст після перевірки.' });
    expect(await queue()).toMatchObject([{ id: game.id, reviewStatus: 'APPROVED', changedAfterReview: true }]);
    expect((await ctx.client().get(`/api/games/${game.slug}`)).status).toBe(200);
    expect((await sendBack(game.id)).status).toBe(409);
    expect((await approve(game.id)).status).toBe(200);
    expect(await queue()).toHaveLength(0);
  });

  it('не схвалює минулу дату, застарілу версію та власну гру', async () => {
    const game = await publish(master.client, { startsAt: FUTURE });
    const seen = (await row(game.id)).updatedAt.toISOString();
    await master.client.patch(`/api/games/${game.id}`, { title: 'Назва після перегляду' });
    expect((await moderator.client.post(`/api/moderation/games/${game.id}/approve`, { updatedAt: seen })).status).toBe(409);
    await ctx.prisma.game.update({ where: { id: game.id }, data: { startsAt: PAST } });
    expect((await approve(game.id)).status).toBe(409);
    expect((await row(game.id)).reviewStatus).toBe('PENDING');

    const own = await publish(moderator.client, { title: 'Гра модератора' });
    expect(own.reviewStatus).toBe('PENDING');
    expect((await approve(own.id)).status).toBe(403);
    expect((await sendBack(own.id)).status).toBe(403);
  });

  it('розділ модерації бачать лише модератор і адмін', async () => {
    const admin = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
    const editor = await createLoggedInUser(ctx, { role: UserRole.EDITOR });
    const game = await publish(master.client);
    for (const { client } of [master, player, editor]) {
      expect((await client.get('/api/moderation/games')).status).toBe(403);
      expect((await client.get('/api/moderation/summary')).status).toBe(403);
      expect((await client.post(`/api/moderation/games/${game.id}/approve`, { updatedAt: FUTURE })).status).toBe(403);
      expect((await client.post(`/api/moderation/games/${game.id}/return`, { reason: 'Ні' })).status).toBe(403);
    }
    expect((await ctx.client().get('/api/moderation/games')).status).toBe(401);
    expect((await admin.client.get('/api/moderation/summary')).data()).toMatchObject({ games: 1 });
  });

  it('блокування майстра прибирає гру з черги в чернетки', async () => {
    const admin = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
    const game = await publish(master.client);
    await ctx.prisma.game.update({ where: { id: game.id }, data: { startsAt: PAST } });
    await admin.client.post(`/api/users/${master.user.id}/block`, { reason: 'Спам' });
    expect(await row(game.id)).toMatchObject({ status: 'DRAFT', reviewStatus: null });
    expect(await queue()).toHaveLength(0);
  });

  it('рахуються лише власні ігри майстра', async () => {
    const other = await createUser(ctx.prisma, { role: UserRole.GAME_MASTER });
    await conducted(other.id, 3);
    expect((await publish(master.client)).reviewStatus).toBe('PENDING');
  });
});

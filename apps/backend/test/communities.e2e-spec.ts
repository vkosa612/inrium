import { GameStatus, UserRole, type CommunityMemberStatus } from '@prisma/client';
import { createGame, createLoggedInUser, resetDatabase, TEST_PASSWORD } from './support/factories';
import { makePng } from './support/images';
import { createTestApp, TestContext } from './support/test-app';

type LoggedIn = Awaited<ReturnType<typeof createLoggedInUser>>;
type Item = { id: string; slug: string; updatedAt: string; community: { id: string; slug: string } | null };
type Notice = { type: string; url: string; communityName: string | null; reason: string | null; playerName: string | null; itemTitle: string | null };

const DESCRIPTION = 'Граємо щосуботи у Львові.';

describe('Живі спільноти', () => {
  let ctx: TestContext;
  let siteAdmin: LoggedIn;
  let lead: LoggedIn;
  let person: LoggedIn;
  let club: { id: string; slug: string };

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.close();
  });
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.rateLimit.resetAll();
    siteAdmin = await createLoggedInUser(ctx, { role: UserRole.ADMIN });
    lead = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
    person = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER, isAuthor: true, displayName: 'Олена' });
    club = await makeCommunity('lviv');
    await grant(club.id, lead);
  });

  const makeCommunity = (slug: string, isPublished = true) =>
    ctx.prisma.community.create({ data: { name: `Клуб ${slug}`, slug, description: DESCRIPTION, isPublished } });
  const grant = (id: string, who: LoggedIn, by = siteAdmin) => by.client.put(`/api/communities/${id}/admins/${who.user.id}`, {});
  const revoke = (id: string, who: LoggedIn, by = siteAdmin) => by.client.delete(`/api/communities/${id}/admins/${who.user.id}`);
  const join = (who: LoggedIn, message?: string, id = club.id) => who.client.post(`/api/communities/${id}/join`, { message });
  const leave = (who: LoggedIn, id = club.id) => who.client.post(`/api/communities/${id}/leave`, {});
  const decide = (action: string, who: LoggedIn, by = lead, body: object = {}, id = club.id) =>
    by.client.post(`/api/communities/${id}/members/${who.user.id}/${action}`, body);
  const setMember = (who: LoggedIn, status: CommunityMemberStatus = 'MEMBER', communityId = club.id) =>
    ctx.prisma.communityMember.create({ data: { communityId, userId: who.user.id, status } });
  const page = async (slug = club.slug) =>
    (await ctx.client().get(`/api/communities/${slug}`)).data<{ memberCount: number; acceptsRequests: boolean; description: string }>();
  const statusOf = async (who: LoggedIn, id = club.id) =>
    (await ctx.prisma.communityMember.findUnique({ where: { communityId_userId: { communityId: id, userId: who.user.id } } }))?.status;
  const notices = async (who: LoggedIn) => (await who.client.get('/api/notifications')).data<{ items: Notice[] }>().items;
  const types = async (who: LoggedIn) => (await notices(who)).map((n) => n.type);
  const log = async () => (await ctx.prisma.adminAction.findMany({ orderBy: { createdAt: 'asc' } })).map((a) => a.type);

  describe('заявки та учасники', () => {
    it('заявка, рішення, лічильник і сповіщення', async () => {
      expect(await page()).toMatchObject({ memberCount: 1, acceptsRequests: true });
      expect((await join(person, '  Граю давно  ')).data()).toEqual({ membership: { status: 'PENDING', isAdmin: false } });
      expect((await join(person)).status).toBe(409);
      expect((await page()).memberCount).toBe(1);
      expect((await notices(lead))[0]).toMatchObject({
        type: 'JOIN_REQUESTED', communityName: 'Клуб lviv', playerName: 'Олена', reason: null, url: `/my/communities/${club.id}`,
      });

      const waiting = await lead.client.get(`/api/communities/${club.id}/members?status=PENDING`);
      expect(waiting.data()).toMatchObject({ total: 1, items: [{ message: 'Граю давно', user: { displayName: 'Олена' } }] });
      expect(waiting.raw).not.toMatch(/email|@example/);

      expect((await decide('approve', person)).status).toBe(200);
      expect((await page()).memberCount).toBe(2);
      expect((await notices(person))[0]).toMatchObject({ type: 'JOIN_APPROVED', url: `/communities/${club.slug}` });
      expect((await person.client.get('/api/communities/my/list')).data()).toMatchObject({
        memberships: [{ status: 'MEMBER', isAdmin: false, community: { slug: club.slug } }], proposals: [],
      });
    });

    it('відмова, повторна заявка, відкликання, вихід і виключення', async () => {
      await join(person);
      await decide('reject', person, lead, { reason: 'Набір закрито' });
      expect((await notices(person))[0]).toMatchObject({ type: 'JOIN_REJECTED', reason: 'Набір закрито' });
      expect((await join(person)).status).toBe(200);
      expect((await leave(person)).data()).toMatchObject({ membership: { status: 'WITHDRAWN' } });
      expect((await decide('approve', person)).status).toBe(409);

      await join(person);
      await decide('approve', person);
      expect((await leave(person)).data()).toMatchObject({ membership: { status: 'LEFT' } });
      expect((await page()).memberCount).toBe(1);
      expect((await leave(person)).status).toBe(409);

      await join(person);
      await decide('approve', person);
      expect((await decide('remove', person, lead, { reason: 'Порушення' })).status).toBe(200);
      expect((await notices(person))[0]).toMatchObject({ type: 'MEMBER_REMOVED', reason: 'Порушення' });
      expect((await page()).memberCount).toBe(1);
      expect((await join(person)).status).toBe(200);
    });

    it('двоє адмінів вирішують одночасно: одне рішення, одне сповіщення', async () => {
      await grant(club.id, person);
      const applicant = await createLoggedInUser(ctx);
      await join(applicant);
      const results = await Promise.all([decide('approve', applicant), decide('reject', applicant, person)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await notices(applicant)).toHaveLength(1);
    });

    it('дві одночасні заявки однієї людини дають одну', async () => {
      const results = await Promise.all([join(person), join(person)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await types(lead)).toEqual(expect.arrayContaining(['JOIN_REQUESTED']));
      expect(await ctx.prisma.communityEvent.count({ where: { type: 'JOIN_REQUESTED' } })).toBe(1);
    });

    it('без адміна заявок не приймають, а ті, що чекають, розглядає адмін сайту', async () => {
      await join(person);
      await revoke(club.id, lead);
      expect(await page()).toMatchObject({ memberCount: 1, acceptsRequests: false });
      const other = await createLoggedInUser(ctx);
      expect((await join(other)).status).toBe(409);
      expect((await decide('approve', person)).status).toBe(403);
      expect((await decide('approve', person, siteAdmin)).status).toBe(200);
      expect((await siteAdmin.client.get('/api/communities/admin/list')).data()).toMatchObject([
        { slug: club.slug, adminCount: 0, memberCount: 2, pendingCount: 0 },
      ]);
    });
  });

  describe('права', () => {
    it('адмін однієї спільноти нічого не може в іншій; модератор і учасник теж', async () => {
      const other = await makeCommunity('kyiv');
      await grant(other.id, person);
      const applicant = await createLoggedInUser(ctx);
      const moderator = await createLoggedInUser(ctx, { isModerator: true });
      const member = await createLoggedInUser(ctx);
      await setMember(member);
      await join(applicant);
      for (const who of [person, moderator, member]) {
        for (const action of ['approve', 'reject', 'remove']) expect((await decide(action, applicant, who)).status).toBe(403);
        const base = `/api/communities/${club.id}`;
        expect((await who.client.get(`${base}/manage`)).status).toBe(403);
        expect((await who.client.get(`${base}/members`)).status).toBe(403);
        expect((await who.client.patch(`${base}/page`, { description: 'Чужий новий опис' })).status).toBe(403);
        expect((await who.client.post(`${base}/games/x/untag`, {})).status).toBe(403);
        expect(
          (await who.client.upload(`${base}/cover`, { filename: 'a.png', contentType: 'image/png', content: makePng() })).status,
        ).toBe(403);
      }
      expect(await statusOf(applicant)).toBe('PENDING');
      expect((await ctx.client().get(`/api/communities/${club.id}/members`)).status).toBe(401);
    });

    it('адмін спільноти змінює опис і обкладинку, але не назву, адресу, видимість чи склад адмінів', async () => {
      const base = `/api/communities/${club.id}`;
      expect((await lead.client.patch(`${base}/page`, { description: 'Новий опис клубу' })).status).toBe(200);
      expect((await page()).description).toBe('Новий опис клубу');
      const cover = await lead.client.upload(`${base}/cover`, { filename: 'a.png', contentType: 'image/png', content: makePng() });
      expect(cover.status).toBe(201);
      expect((await ctx.client().get(`/api/communities/${club.slug}`)).data()).toMatchObject({ coverImageUrl: expect.stringMatching(/^\/uploads\//) });
      expect((await lead.client.patch(`${base}/page`, { description: 'Новий опис клубу', coverImageUrl: '' })).data()).toMatchObject({ coverImageUrl: null });

      for (const extra of [{ name: 'Інша назва' }, { slug: 'x' }, { isPublished: false }, { coverImageUrl: 'https://e.test/a.png' }]) {
        expect((await lead.client.patch(`${base}/page`, { description: 'Новий опис клубу', ...extra })).status).toBe(400);
      }
      expect((await lead.client.patch(`${base}/page`, { description: 'я'.repeat(5001) })).status).toBe(400);
      expect((await lead.client.patch(base, { name: 'Інша назва' })).status).toBe(403);
      expect((await lead.client.delete(base)).status).toBe(403);
      expect((await grant(club.id, person, lead)).status).toBe(403);
      expect((await revoke(club.id, lead, lead)).status).toBe(403);
      expect((await lead.client.get('/api/admin/stats')).status).toBe(403);
    });

    it('право адміна видає й забирає лише адмін сайту, це є в журналі та сповіщеннях', async () => {
      expect((await grant(club.id, lead)).status).toBe(409);
      expect((await decide('remove', lead, siteAdmin)).status).toBe(409);
      expect((await revoke(club.id, lead)).status).toBe(200);
      expect(await statusOf(lead)).toBe('MEMBER');
      expect(await types(lead)).toEqual(['COMMUNITY_ADMIN_REVOKED', 'COMMUNITY_ADMIN_GRANTED']);
      expect(await log()).toEqual(['COMMUNITY_ADMIN_GRANTED', 'COMMUNITY_ADMIN_REVOKED']);
      expect((await lead.client.get('/api/auth/me')).data()).toMatchObject({ role: 'GAME_MASTER' });
    });
  });

  describe('блокування та видалення акаунта', () => {
    const block = (who: LoggedIn) => siteAdmin.client.post(`/api/users/${who.user.id}/block`, { reason: 'Перевірка' });

    it('заблокований не рахується й не керує, після розблокування повертається; його заявки відкликано', async () => {
      const other = await makeCommunity('kyiv');
      await grant(other.id, person);
      await join(lead, 'Візьміть', other.id);
      expect((await block(lead)).status).toBe(200);
      expect(await page()).toMatchObject({ memberCount: 0, acceptsRequests: false });
      expect(await statusOf(lead, other.id)).toBe('WITHDRAWN');
      expect((await join(person)).status).toBe(409);
      await siteAdmin.client.post(`/api/users/${lead.user.id}/unblock`, {});
      expect(await page()).toMatchObject({ memberCount: 1, acceptsRequests: true });
    });

    it('видалення акаунта стирає членство, тексти заявок і несхвалену спільноту', async () => {
      await join(person, 'Особистий текст');
      await decide('approve', person);
      await person.client.post('/api/communities/proposals', { name: 'Моя', description: DESCRIPTION });
      const res = await person.client.post('/api/users/me/delete-account', { password: TEST_PASSWORD, confirmation: 'ВИДАЛИТИ' });
      expect(res.status).toBe(201);
      expect((await page()).memberCount).toBe(1);
      expect(await ctx.prisma.communityMember.count({ where: { userId: person.user.id } })).toBe(0);
      expect(await ctx.prisma.communityEvent.count({ where: { note: { not: null } } })).toBe(0);
      expect(await ctx.prisma.community.count()).toBe(1);
    });
  });

  describe('теги', () => {
    const makeGame = (who: LoggedIn, extra: object = {}) =>
      who.client.post('/api/games', { title: 'Прокляття Страда', description: 'Готична пригода для чотирьох.', ...extra });
    const makeArticle = (who: LoggedIn, extra: object = {}) =>
      who.client.post('/api/content', { title: 'Як ми граємо', type: 'ARTICLE', content: 'Текст', status: 'PUBLISHED', ...extra });
    const tagged = async (path: string) =>
      (await ctx.client().get(path)).data<{ items: Array<{ title: string }> }>().items.map((i) => i.title);
    const gamesOf = (when: string) => tagged(`/api/games?community=${club.slug}&when=${when}`);
    const articlesOf = () => tagged(`/api/content?type=ARTICLE&community=${club.slug}`);

    it('тег ставить лише учасник, навіть прямим запитом', async () => {
      for (const status of [undefined, 'PENDING', 'LEFT', 'REMOVED'] as const) {
        await ctx.prisma.communityMember.deleteMany({ where: { userId: person.user.id } });
        if (status) await setMember(person, status);
        expect((await makeGame(person, { communityId: club.id })).status).toBe(403);
        expect((await makeArticle(person, { communityId: club.id })).status).toBe(403);
      }
      const hidden = await makeCommunity('hidden', false);
      await setMember(person, 'MEMBER', hidden.id);
      expect((await makeGame(person, { communityId: hidden.id })).status).toBe(403);
      expect((await makeGame(person, { communityId: 'nope' })).status).toBe(403);
      expect(await ctx.prisma.game.count()).toBe(0);
      expect((await makeGame(lead, { communityId: club.id })).status).toBe(201);
    });

    it('тег видно на грі та статті, а після виходу він лишається і форма зберігається', async () => {
      await setMember(person);
      const article = (await makeArticle(person, { communityId: club.id })).data<Item>();
      const created = (await makeGame(person, { communityId: club.id })).data<Item>();
      await ctx.prisma.game.update({ where: { id: created.id }, data: { status: 'OPEN', reviewStatus: 'APPROVED' } });
      const tag = { id: club.id, slug: club.slug, name: 'Клуб lviv' };
      const anon = ctx.client();
      expect((await anon.get(`/api/games/${created.slug}`)).data<Item>().community).toEqual(tag);
      expect((await anon.get(`/api/content/${article.slug}`)).data<Item>().community).toEqual(tag);

      await leave(person);
      expect((await person.client.patch(`/api/games/${created.id}`, { title: 'Нова назва', communityId: club.id })).status).toBe(200);
      expect((await person.client.patch(`/api/content/${article.id}`, { title: 'Нова назва', communityId: club.id })).status).toBe(200);
      expect(await gamesOf('upcoming')).toEqual(['Нова назва']);
      expect((await person.client.patch(`/api/games/${created.id}`, { communityId: '' })).status).toBe(200);
      expect((await person.client.patch(`/api/games/${created.id}`, { communityId: club.id })).status).toBe(403);
      expect(await gamesOf('upcoming')).toEqual([]);
    });

    it('редактор у чужій статті тег лишає або знімає, але не ставить; новинам тег не потрібен', async () => {
      const editor = await createLoggedInUser(ctx, { role: UserRole.EDITOR });
      const other = await makeCommunity('kyiv');
      await setMember(person);
      await setMember(editor);
      await setMember(editor, 'MEMBER', other.id);
      const article = (await makeArticle(person, { communityId: club.id })).data<Item>();
      const patch = (body: object) => editor.client.patch(`/api/content/${article.id}`, body);
      expect((await patch({ communityId: other.id })).status).toBe(403);
      expect((await patch({ communityId: club.id })).data<Item>().community).toMatchObject({ id: club.id });
      expect((await patch({ communityId: club.id, type: 'NEWS' })).data<Item>().community).toBeNull();
      const news = await makeArticle(editor, { type: 'NEWS', title: 'Новина', communityId: club.id });
      expect(news.data<Item>().community).toBeNull();
    });

    it('на сторінці спільноти лише публічні матеріали, минулі ігри окремо', async () => {
      const add = async (title: string, status: GameStatus, startsAt: string | null, extra: object = {}) => {
        const game = await createGame(ctx.prisma, lead.user.id, { title, status });
        await ctx.prisma.game.update({ where: { id: game.id }, data: { communityId: club.id, startsAt, ...extra } });
      };
      await add('Пізніша', 'OPEN', '2099-02-01T17:00:00Z');
      await add('Найближча', 'FULL', '2099-01-01T17:00:00Z');
      await add('Без дати', 'OPEN', null);
      await add('Триває', 'IN_PROGRESS', '2020-06-01T17:00:00Z');
      await add('Давня', 'FINISHED', '2020-01-01T17:00:00Z');
      await add('Недавня', 'OPEN', '2021-01-01T17:00:00Z');
      await add('Чернетка', 'DRAFT', null);
      await add('Скасована', 'CANCELLED', null);
      await add('На перевірці', 'OPEN', null, { reviewStatus: 'PENDING' });
      await add('Прибрана', 'OPEN', null, { removedAt: new Date() });
      expect(await gamesOf('upcoming')).toEqual(['Триває', 'Найближча', 'Пізніша', 'Без дати']);
      expect(await gamesOf('past')).toEqual(['Недавня', 'Давня']);

      await setMember(person);
      await makeArticle(person, { title: 'Видима', communityId: club.id });
      await makeArticle(person, { title: 'Чернетка статті', communityId: club.id, status: 'DRAFT' });
      expect(await articlesOf()).toEqual(['Видима']);
    });

    it('прихована спільнота не лишає слідів, видалена не забирає матеріалів', async () => {
      await setMember(person);
      const article = (await makeArticle(person, { communityId: club.id })).data<Item>();
      await siteAdmin.client.patch(`/api/communities/${club.id}`, { isPublished: false });
      const anon = ctx.client();
      expect((await anon.get(`/api/content/${article.slug}`)).data<Item>().community).toBeNull();
      expect(await articlesOf()).toEqual([]);
      for (const url of ['/api/communities', '/api/home', '/api/sitemap']) expect((await anon.get(url)).raw).not.toContain('Клуб lviv');
      expect((await join(await createLoggedInUser(ctx))).status).toBe(404);

      expect((await siteAdmin.client.delete(`/api/communities/${club.id}`)).status).toBe(204);
      expect((await anon.get(`/api/content/${article.slug}`)).status).toBe(200);
      expect(await log()).toContain('COMMUNITY_DELETED');
    });

    it('адмін спільноти знімає тег з чужого матеріалу, автор дізнається', async () => {
      await setMember(person);
      const article = (await makeArticle(person, { communityId: club.id })).data<Item>();
      const other = await makeCommunity('kyiv');
      await grant(other.id, person);
      const untag = (by: LoggedIn, id: string) => by.client.post(`/api/communities/${id}/articles/${article.id}/untag`, { reason: 'Не про нас' });
      expect((await untag(person, other.id)).status).toBe(409);
      expect((await untag(lead, club.id)).status).toBe(200);
      expect((await untag(lead, club.id)).status).toBe(409);
      expect(await articlesOf()).toEqual([]);
      expect((await ctx.client().get(`/api/content/${article.slug}`)).status).toBe(200);
      expect((await notices(person))[0]).toMatchObject({ type: 'COMMUNITY_UNTAGGED', itemTitle: 'Як ми граємо', reason: 'Не про нас' });
    });
  });

  describe('нові спільноти від користувачів', () => {
    const propose = (who: LoggedIn, extra: object = {}) =>
      who.client.post('/api/communities/proposals', { name: 'Клуб lviv', description: DESCRIPTION, ...extra });
    const approve = (id: string, updatedAt: string, by = siteAdmin) => by.client.post(`/api/communities/${id}/approve`, { updatedAt });
    const queue = async () => (await siteAdmin.client.get('/api/communities/admin/proposals')).data<{ items: Item[] }>().items;

    it('до схвалення її ніде немає, після схвалення автор стає адміном', async () => {
      const proposal = (await propose(person)).data<Item>();
      expect(proposal.slug).toBe('klub-lviv');
      const anon = ctx.client();
      expect((await anon.get(`/api/communities/${proposal.slug}`)).status).toBe(404);
      for (const url of ['/api/communities', '/api/home', '/api/sitemap']) expect((await anon.get(url)).raw).not.toContain(proposal.slug);
      expect((await siteAdmin.client.get('/api/moderation/summary')).data()).toMatchObject({ communities: 1 });
      // Навіть адмін сайту не публікує її в обхід схвалення.
      await siteAdmin.client.patch(`/api/communities/${proposal.id}`, { isPublished: true });
      expect((await anon.get(`/api/communities/${proposal.slug}`)).status).toBe(404);
      expect((await grant(proposal.id, person)).status).toBe(409);

      const [waiting] = await queue();
      expect((await approve(waiting.id, waiting.updatedAt, person)).status).toBe(403);
      expect((await approve(waiting.id, waiting.updatedAt)).status).toBe(200);
      expect((await approve(waiting.id, waiting.updatedAt)).status).toBe(409);
      expect(await page(proposal.slug)).toMatchObject({ memberCount: 1, acceptsRequests: true });
      expect((await person.client.get(`/api/communities/${proposal.id}/manage`)).status).toBe(200);
      expect(await types(person)).toEqual(['COMMUNITY_APPROVED']);
      expect(await log()).toContain('COMMUNITY_APPROVED');
    });

    it('повернута з причиною, виправлена й знову в черзі; змінену після перегляду схвалити не можна', async () => {
      const { id } = (await propose(person)).data<Item>();
      const sendBack = (reason?: string) => siteAdmin.client.post(`/api/communities/${id}/return`, { reason });
      expect((await sendBack()).status).toBe(400);
      expect((await sendBack('Допишіть місто')).status).toBe(200);
      expect(await queue()).toHaveLength(0);
      expect((await person.client.get(`/api/communities/proposals/${id}`)).data()).toMatchObject({ reviewStatus: 'RETURNED', reviewReason: 'Допишіть місто' });
      expect((await notices(person))[0]).toMatchObject({ type: 'COMMUNITY_RETURNED', reason: 'Допишіть місто', url: `/my/communities/proposals/${id}` });

      const edit = (description: string, by = person) => by.client.patch(`/api/communities/proposals/${id}`, { name: 'Клуб Луцьк', description });
      expect((await edit('Чужий текст заявки', lead)).status).toBe(403);
      expect((await edit('Граємо щосуботи в Луцьку.')).data()).toMatchObject({ reviewStatus: 'PENDING', slug: 'klub-lutsk' });
      const [seen] = await queue();
      await edit('Зовсім інший текст заявки.');
      expect((await approve(id, seen.updatedAt)).status).toBe(409);
      expect((await approve(id, (await queue())[0].updatedAt)).status).toBe(200);
      expect((await edit('Після схвалення вже ні')).status).toBe(409);
    });

    it('одна відкрита заявка на людину, зайнята адреса отримує номер', async () => {
      const results = await Promise.all([propose(person), propose(person)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect((await propose(lead)).data<Item>().slug).toBe('klub-lviv-2');
      expect((await propose(await createLoggedInUser(ctx), { slug: 'x' })).status).toBe(400);
      expect((await ctx.client().post('/api/communities/proposals', { name: 'Клуб', description: DESCRIPTION })).status).toBe(401);
    });

    it('обкладинку заявки завантажує лише її автор; заявки заблокованого не в черзі', async () => {
      const { id } = (await propose(person)).data<Item>();
      const upload = (by: LoggedIn) =>
        by.client.upload(`/api/communities/${id}/cover`, { filename: 'a.png', contentType: 'image/png', content: makePng() });
      expect((await upload(lead)).status).toBe(403);
      expect((await upload(person)).status).toBe(201);
      const [seen] = await queue();
      await siteAdmin.client.post(`/api/users/${person.user.id}/block`, { reason: 'Перевірка' });
      expect(await queue()).toHaveLength(0);
      expect((await approve(id, seen.updatedAt)).status).toBe(409);
    });
  });
});

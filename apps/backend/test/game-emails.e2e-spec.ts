import { GameApplicationStatus, UserRole, UserStatus } from '@prisma/client';
import { createApplication, createGame, createLoggedInUser, resetDatabase } from './support/factories';
import { createTestApp, type TestContext } from './support/test-app';

type LoggedIn = Awaited<ReturnType<typeof createLoggedInUser>>;

const HOUR = 60 * 60 * 1000;

describe('Листи про ігри та заявки', () => {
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
    ctx.mail.clear();
    master = await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER });
    player = await createLoggedInUser(ctx);
    game = await createGame(ctx.prisma, master.user.id, { title: 'Дракони & <b>підземелля</b>' });
    await ctx.prisma.game.update({ where: { id: game.id }, data: { startsAt: new Date('2027-01-15T17:00:00Z') } });
  });

  const apply = async (who = player) => {
    const res = await who.client.post(`/api/games/${game.id}/apply`, { message: 'https://spam.example' });
    expect(res.status).toBe(201);
    return res.data<{ id: string }>().id;
  };
  const decide = async (appId: string, action: string, body: object = {}) => {
    expect((await master.client.patch(`/api/games/${game.id}/applications/${appId}/${action}`, body)).status).toBe(200);
  };
  const reschedule = async (startsAt: string) => {
    expect((await master.client.patch(`/api/games/${game.id}`, { startsAt })).status).toBe(200);
  };
  const cancel = async () => {
    expect((await master.client.post(`/api/games/${game.id}/cancel`, {})).status).toBe(200);
  };
  /** «Минуло досить часу»: усі відкладені листи готові до відправлення. */
  const makeDue = () =>
    ctx.prisma.emailDelivery.updateMany({ data: { sendAfter: new Date(Date.now() - 1000) } });
  const sendAll = async () => {
    await makeDue();
    await ctx.sendGameEmails();
  };
  const deliveries = () => ctx.prisma.emailDelivery.findMany({ orderBy: { createdAt: 'asc' } });
  const subjects = () => ctx.mail.game.map((m) => m.subject);

  it('заявки за п’ять хвилин приходять майстру одним листом без текстів гравців', async () => {
    await apply();
    await apply(await createLoggedInUser(ctx));
    await ctx.sendGameEmails();
    expect(ctx.mail.game).toEqual([]);

    await sendAll();
    expect(ctx.mail.game).toHaveLength(1);
    const [mail] = ctx.mail.game;
    expect(mail.to).toBe(master.user.email);
    expect(mail.text).toContain('Нових заявок на гру «Дракони & <b>підземелля</b>»: 2.');
    expect(mail.text).toContain(`https://inrium.example/my/games/${game.id}/applications`);
    expect(mail.html).toContain('Дракони &amp; &lt;b&gt;підземелля&lt;/b&gt;');
    expect(mail.text + mail.html).not.toContain('spam.example');

    await ctx.sendGameEmails();
    expect(ctx.mail.game).toHaveLength(1);
  });

  it('рішення модератора приходить майстру листом без тексту причини, неактуальне не надсилається', async () => {
    const moderator = await createLoggedInUser(ctx, { isModerator: true });
    const setPending = () => ctx.prisma.game.update({ where: { id: game.id }, data: { status: 'OPEN', reviewStatus: 'PENDING' } });
    const act = async (action: string, body: object) =>
      expect((await moderator.client.post(`/api/moderation/games/${game.id}/${action}`, body)).status).toBe(200);

    await setPending();
    await act('return', { reason: 'Причина https://spam.example' });
    await sendAll();
    expect(subjects()).toEqual(['Гру «Дракони & <b>підземелля</b>» повернено на доопрацювання — INRIUM']);
    expect(ctx.mail.game[0].text).not.toContain('spam.example');
    expect(ctx.mail.game[0].text).toContain(`/my/games/${game.id}/edit`);

    ctx.mail.clear();
    await act('approve', { updatedAt: (await setPending()).updatedAt.toISOString() });
    await sendAll();
    expect(subjects()).toEqual(['Гру «Дракони & <b>підземелля</b>» опубліковано — INRIUM']);

    ctx.mail.clear();
    await act('approve', { updatedAt: (await setPending()).updatedAt.toISOString() });
    await master.client.patch(`/api/games/${game.id}`, { status: 'DRAFT' });
    await sendAll();
    expect(subjects()).toEqual([]);
  });

  it('якщо майстер уже розглянув заявку, листа про неї немає', async () => {
    await decide(await apply(), 'approve');
    await sendAll();
    expect(ctx.mail.game.map((m) => m.to)).toEqual([player.user.email]);
  });

  it.each([
    ['approve', 'Вашу заявку схвалено', 'Початок: 15 січня 2027 р. о 19:00 за Києвом.'],
    ['reject', 'Вашу заявку відхилено', 'Мої заявки: https://inrium.example/my/applications'],
  ])('рішення надсилається одразу: %s', async (action, subject, text) => {
    await decide(await apply(), action, { reason: 'https://spam.example' });
    await ctx.sendGameEmails();
    expect(subjects()).toEqual([expect.stringContaining(subject)]);
    expect(ctx.mail.game[0].text).toContain(text);
    expect(ctx.mail.game[0].text).not.toContain('spam.example');
  });

  it('про виключення приходить лист, а застаріле схвалення вже не надсилається', async () => {
    const appId = await apply();
    await decide(appId, 'approve');
    await decide(appId, 'remove');
    await ctx.sendGameEmails();
    expect(subjects()).toEqual([expect.stringContaining('Вас виключено з гри')]);
  });

  describe('перенесення', () => {
    beforeEach(() => createApplication(ctx.prisma, game.id, player.user.id, GameApplicationStatus.APPROVED));

    it('кілька змін поспіль дають один лист з остаточною датою', async () => {
      await reschedule('2027-01-16T17:00:00Z');
      await reschedule('2027-01-17T18:00:00Z');
      await sendAll();
      expect(ctx.mail.game).toHaveLength(1);
      expect(ctx.mail.game[0].text).toContain('Було: 15 січня 2027 р. о 19:00 за Києвом.');
      expect(ctx.mail.game[0].text).toContain('Стало: 17 січня 2027 р. о 20:00 за Києвом.');
    });

    it('якщо дату повернули, листа немає', async () => {
      await reschedule('2027-01-16T17:00:00Z');
      await reschedule('2027-01-15T17:00:00Z');
      await sendAll();
      expect(ctx.mail.game).toEqual([]);
      expect((await deliveries()).map((d) => d.status)).toEqual(['SKIPPED']);
    });

    it('скасування замінює лист про перенесення', async () => {
      await reschedule('2027-01-16T17:00:00Z');
      await cancel();
      await sendAll();
      expect(subjects()).toEqual([expect.stringMatching(/^Гру .* скасовано/)]);
    });
  });

  it('не пише тим, хто вимкнув листи, не підтвердив пошту або заблокований', async () => {
    const people = await Promise.all([1, 2, 3, 4].map(() => createLoggedInUser(ctx)));
    for (const { user } of people) await createApplication(ctx.prisma, game.id, user.id);
    const [off, unverified, blocked, regular] = people;
    expect((await off.client.patch('/api/users/me', { gameEmailsEnabled: false })).data()).toMatchObject({ gameEmailsEnabled: false });
    await ctx.prisma.user.update({ where: { id: unverified.user.id }, data: { emailVerified: false } });
    await cancel();
    await ctx.prisma.user.update({ where: { id: blocked.user.id }, data: { status: UserStatus.BLOCKED } });
    await ctx.sendGameEmails();
    expect(ctx.mail.game.map((m) => m.to)).toEqual([regular.user.email]);
    // На сайті сповіщення є в усіх.
    expect(await ctx.prisma.notification.count()).toBe(4);
  });

  describe('збої', () => {
    beforeEach(async () => {
      await decide(await apply(), 'approve');
      await ctx.prisma.emailDelivery.deleteMany({ where: { type: 'APPLICATION_SUBMITTED' } });
    });

    it('тимчасова помилка: повтори через 1 хв, 5 хв, 30 хв, 2 год і 12 год, потім кінець', async () => {
      ctx.mail.onDeliver = () => ({ status: 'RETRY', code: 'ECONNECTION', serverDown: true });
      const waits: number[] = [];
      for (let i = 0; i < 5; i += 1) {
        await sendAll();
        const [d] = await deliveries();
        expect(d).toMatchObject({ status: 'PENDING', attempts: i + 1, lockedUntil: null, lastError: 'ECONNECTION' });
        waits.push(Math.round((d.sendAfter.getTime() - Date.now()) / 60_000));
      }
      expect(waits).toEqual([1, 5, 30, 120, 720]);
      await sendAll();
      expect((await deliveries())[0].status).toBe('FAILED');
    });

    it('після відновлення сервера лист надходить', async () => {
      ctx.mail.onDeliver = () => ({ status: 'RETRY', code: 'ECONNECTION', serverDown: true });
      await sendAll();
      ctx.mail.onDeliver = () => ({ status: 'SENT' });
      await sendAll();
      expect(ctx.mail.game).toHaveLength(1);
      expect((await deliveries())[0]).toMatchObject({ status: 'SENT', attempts: 2, lastError: null });
    });

    it('неіснуюча адреса: без повторів', async () => {
      ctx.mail.onDeliver = () => ({ status: 'REJECTED', code: 'EENVELOPE 550' });
      await sendAll();
      expect((await deliveries())[0]).toMatchObject({ status: 'FAILED', attempts: 1 });
    });

    it('процес зупинився під час відправлення: лист бере інша спроба, але не раніше ніж мине блокування', async () => {
      const [{ id }] = await deliveries();
      await ctx.prisma.emailDelivery.update({
        where: { id },
        data: { attempts: 1, lockedUntil: new Date(Date.now() + HOUR) },
      });
      await sendAll();
      expect(ctx.mail.game).toEqual([]);
      await ctx.prisma.emailDelivery.update({ where: { id }, data: { lockedUntil: new Date(Date.now() - 1000) } });
      await sendAll();
      expect(ctx.mail.game).toHaveLength(1);
    });

    it('лист, старший за добу, не надсилається', async () => {
      await ctx.prisma.emailDelivery.updateMany({ data: { createdAt: new Date(Date.now() - 25 * HOUR) } });
      await sendAll();
      expect((await deliveries())[0].status).toBe('SKIPPED');
      expect(ctx.mail.game).toEqual([]);
    });
  });

  it('кілька обробників одночасно надсилають кожен лист один раз', async () => {
    const people = await Promise.all(Array.from({ length: 8 }, () => createLoggedInUser(ctx)));
    for (const { user } of people) await createApplication(ctx.prisma, game.id, user.id);
    await cancel();
    ctx.mail.onDeliver = async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { status: 'SENT' };
    };
    await Promise.all([ctx.sendGameEmails(), ctx.sendGameEmails(), ctx.sendGameEmails()]);
    expect(ctx.mail.game.map((m) => m.to).sort()).toEqual(people.map((p) => p.user.email).sort());
  });

  it('заявка, подана під час відправлення листа, потрапляє в наступний лист', async () => {
    await apply();
    const late = await createLoggedInUser(ctx);
    ctx.mail.onDeliver = async () => {
      await apply(late);
      ctx.mail.onDeliver = () => ({ status: 'SENT' });
      return { status: 'SENT' };
    };
    await sendAll();
    expect(await deliveries()).toEqual([
      expect.objectContaining({ status: 'SENT' }),
      expect.objectContaining({ status: 'PENDING' }),
    ]);
    await sendAll();
    expect(ctx.mail.game.map((m) => m.text)).toEqual([expect.stringContaining(': 1.'), expect.stringContaining(': 1.')]);
  });

  it('без SMTP черга не росте, сповіщення на сайті лишаються', async () => {
    const configured = jest.spyOn(ctx.mail, 'isConfigured').mockReturnValue(false);
    await apply();
    configured.mockRestore();
    expect(await ctx.prisma.emailDelivery.count()).toBe(0);
    expect(await ctx.prisma.notification.count()).toBe(1);
  });

  it('прибирання: надіслані листи 30 днів, сповіщення 180 днів', async () => {
    await decide(await apply(), 'approve');
    await sendAll();
    await ctx.prisma.emailDelivery.updateMany({ data: { createdAt: new Date(Date.now() - 31 * 24 * HOUR) } });
    await ctx.cleanUpGameEmails();
    expect(await ctx.prisma.emailDelivery.count()).toBe(0);
    expect(await ctx.prisma.notification.count()).toBe(2);
    await ctx.prisma.notification.updateMany({ data: { createdAt: new Date(Date.now() - 181 * 24 * HOUR) } });
    await ctx.cleanUpGameEmails();
    expect(await ctx.prisma.notification.count()).toBe(0);
  });
});

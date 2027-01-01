import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';
import { createApplication, createGame, createLoggedInUser, createUser, loginAs, resetDatabase } from './support/factories';
import { createTestApp, TestContext } from './support/test-app';

const SECRET = 'test-internal-secret-0123456789abcdef';

describe('Ліміти клієнтів і скидання кешу сторінок', () => {
  let ctx: TestContext;
  let frontend: Server;
  let status = 200;
  const signals: Array<{ key: unknown; tags: string[] }> = [];

  beforeAll(async () => {
    frontend = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        signals.push({ key: req.headers['x-internal-key'], tags: (JSON.parse(body) as { tags: string[] }).tags });
        res.writeHead(status).end();
      });
    });
    await new Promise<void>((resolve) => frontend.listen(0, '127.0.0.1', resolve));
    ctx = await createTestApp({
      THROTTLE_LIMIT: '5',
      FRONTEND_INTERNAL_URL: `http://127.0.0.1:${(frontend.address() as AddressInfo).port}`,
    });
  });
  afterAll(async () => {
    await ctx.close();
    await new Promise((resolve) => frontend.close(resolve));
  });
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.rateLimit.resetAll();
    signals.length = 0;
    status = 200;
  });

  const statuses = async (ip: string, count: number, headers?: Record<string, string>) => {
    const client = ctx.client({ ip });
    const out: number[] = [];
    for (let i = 0; i < count; i += 1) out.push((await client.get('/api/home', { headers })).status);
    return out;
  };

  it('клієнт понад ліміт отримує 429, рендер сайту з ключем — ні', async () => {
    expect(await statuses('203.0.113.1', 6)).toEqual([200, 200, 200, 200, 200, 429]);
    expect(await statuses('203.0.113.2', 12, { 'x-internal-key': SECRET })).toEqual(Array(12).fill(200));
  });

  it('хибний ключ ліміт не обходить', async () => {
    expect((await statuses('203.0.113.3', 6, { 'x-internal-key': 'guess' })).at(-1)).toBe(429);
  });

  it('заявки обмежено на акаунт, а не на адресу', async () => {
    const master = await createUser(ctx.prisma, { role: 'GAME_MASTER' });
    const game = await createGame(ctx.prisma, master.id);
    const a = ctx.client({ ip: '198.51.100.1' });
    const b = ctx.client({ ip: '198.51.100.1' });
    for (const client of [a, b]) await loginAs(client, (await createUser(ctx.prisma)).email);

    const seen: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      seen.push((await a.post(`/api/games/${game.id}/apply`, {}, { headers: { 'x-internal-key': SECRET } })).status);
    }
    expect(seen[0]).toBe(201);
    expect(seen.at(-1)).toBe(429);
    expect((await b.post(`/api/games/${game.id}/apply`, {})).status).toBe(201);
  });

  it('схвалення гравця скидає сторінки ігор, подання заявки — ні', async () => {
    const { user: master, client: gm } = await createLoggedInUser(ctx, { role: 'GAME_MASTER' });
    const game = await createGame(ctx.prisma, master.id);
    const { client: player } = await createLoggedInUser(ctx);

    const applied = await player.post(`/api/games/${game.id}/apply`, {});
    expect(applied.status).toBe(201);
    expect(signals).toEqual([]);

    const res = await gm.patch(`/api/games/${game.id}/applications/${applied.data<{ id: string }>().id}/approve`, {});
    expect(res.status).toBe(200);
    expect(signals).toEqual([{ key: SECRET, tags: ['games'] }]);
  });

  it('невдала зміна нічого не скидає, збій frontend не ламає збереження', async () => {
    const { user: master, client: gm } = await createLoggedInUser(ctx, { role: 'GAME_MASTER' });
    const game = await createGame(ctx.prisma, master.id);
    const player = await createUser(ctx.prisma);
    const app = await createApplication(ctx.prisma, game.id, player.id);

    expect((await gm.patch(`/api/games/${game.id}/applications/nope/approve`, {})).status).toBe(404);
    expect(signals).toEqual([]);

    status = 500;
    expect((await gm.patch(`/api/games/${game.id}/applications/${app.id}/approve`, {})).status).toBe(200);
    expect(signals).toHaveLength(1);
  });
});

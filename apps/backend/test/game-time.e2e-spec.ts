import { UserRole } from '@prisma/client';
import { createLoggedInUser, resetDatabase } from './support/factories';
import { createTestApp, TestContext } from './support/test-app';
import type { TestClient } from './support/test-client';

describe('Дата початку гри', () => {
  let ctx: TestContext;
  let master: TestClient;
  const create = (slug: string, startsAt?: string) =>
    master.post('/api/games', { title: 'Гра з датою', slug, description: 'Опис гри для тесту', startsAt });

  beforeAll(async () => {
    ctx = await createTestApp();
    await resetDatabase(ctx.prisma);
    master = (await createLoggedInUser(ctx, { role: UserRole.GAME_MASTER })).client;
  });
  afterAll(async () => {
    await ctx.close();
  });

  it.each([
    ['utc', '2027-01-15T17:00:00.000Z'],
    ['offset', '2027-01-15T19:00:00+02:00'],
  ])('приймає момент з поясом (%s)', async (slug, startsAt) => {
    const res = await create(slug, startsAt);
    expect(res.status).toBe(201);
    expect(res.data<{ startsAt: string }>().startsAt).toBe('2027-01-15T17:00:00.000Z');
  });

  it('null прибирає дату, а запит без дати її не чіпає', async () => {
    const { id } = (await create('clear', '2027-01-15T17:00:00Z')).data<{ id: string }>();
    const patch = async (body: object) => (await master.patch(`/api/games/${id}`, body)).data<{ startsAt: string | null }>().startsAt;
    expect(await patch({ title: 'Нова назва' })).toBe('2027-01-15T17:00:00.000Z');
    expect(await patch({ startsAt: null })).toBeNull();
  });

  it.each(['2027-01-15T19:00', '2027-01-15T19:00:00.000', '2027-01-15', 'завтра'])(
    'відхиляє дату без поясу: %s',
    async (startsAt) => {
      expect((await create('no-zone', startsAt)).status).toBe(400);
    },
  );
});

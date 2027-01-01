import { assertDescribed, check } from './support/openapi-check';

const schema = {
  type: 'object',
  properties: { id: { type: 'string' }, note: { type: 'string', nullable: true } },
  required: ['id', 'note'],
};

describe('звірка відповідей з описом API', () => {
  it('приймає відповідь, що збігається з описом', () => {
    expect(check(schema, { id: '1', note: null }, 'body')).toEqual([]);
  });

  it('знаходить відсутнє, зайве й хибне поле', () => {
    expect(check(schema, { id: null, secret: 1 }, 'body')).toEqual([
      'body.note: немає у відповіді',
      'body.id: null, але поле не nullable',
      'body.secret: немає в описі',
    ]);
  });

  it('кидає помилку, якщо ендпоінт віддав не те, що описано', () => {
    const body = { success: true, timestamp: '2027-01-01T00:00:00.000Z', data: { status: 'ok' } };
    expect(() => assertDescribed('GET', '/api/health', 200, body)).not.toThrow();
    expect(() => assertDescribed('GET', '/api/health', 200, { ...body, data: {} })).toThrow('body.data.status');
  });
});

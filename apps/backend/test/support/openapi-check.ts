import document from '../../openapi.json';

interface Schema {
  $ref?: string;
  type?: string;
  nullable?: boolean;
  enum?: unknown[];
  allOf?: Schema[];
  oneOf?: Schema[];
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean | Schema;
}
interface Operation {
  responses: Record<string, { content?: Record<string, { schema: Schema }> }>;
}

const schemas = document.components.schemas as Record<string, Schema>;
const routes = Object.entries(document.paths as unknown as Record<string, Record<string, Operation>>)
  .map(([path, operations]) => ({ path, operations, pattern: new RegExp(`^${path.replace(/\{\w+\}/g, '[^/]+')}$`) }))
  // `/games/my/games` має перемагати `/games/{id}`.
  .sort((a, b) => a.path.split('{').length - b.path.split('{').length);

/**
 * Звіряє успішну відповідь з описом API (`openapi.json`): бракує поля, поле зайве або іншого типу — помилка.
 * Якщо змінили відповідь навмисно, оновіть її клас `*Dto` і запустіть `pnpm api:types`.
 */
export function assertDescribed(method: string, url: string, status: number, body: unknown): void {
  if (status < 200 || status >= 300) return;
  const path = url.split('?')[0];
  const route = routes.find((r) => r.pattern.test(path) && r.operations[method.toLowerCase()]);
  if (!route) return; // не API: файли, тестові маршрути
  const response = route.operations[method.toLowerCase()].responses[status];
  const where = `${method} ${route.path} → ${status}`;
  if (!response) throw new Error(`${where}: такого статусу немає в описі API`);
  const schema = response.content?.['application/json']?.schema;
  const problems = schema ? check(schema, body, 'body') : body === null ? [] : ['body: в описі немає тіла'];
  if (problems.length) throw new Error(`Відповідь не збігається з описом API (pnpm api:types)\n${where}\n${problems.join('\n')}`);
}

export function check(schema: Schema, value: unknown, at: string): string[] {
  if (value === null) return schema.nullable ? [] : [`${at}: null, але поле не nullable`];
  if (schema.$ref) return check(schemas[schema.$ref.split('/').pop()!], value, at);
  if (schema.allOf) return schema.allOf.flatMap((part) => check(part, value, at));
  if (schema.oneOf) {
    return schema.oneOf.some((option) => check(option, value, at).length === 0) ? [] : [`${at}: не підходить жоден варіант`];
  }
  if (schema.enum && !schema.enum.includes(value)) return [`${at}: ${JSON.stringify(value)} немає в переліку`];
  const actual = Array.isArray(value) ? 'array' : typeof value;
  if (schema.type && schema.type !== actual) return [`${at}: ${actual} замість ${schema.type}`];
  if (actual === 'array') return (value as unknown[]).flatMap((item, i) => check(schema.items ?? {}, item, `${at}[${i}]`));
  if (actual !== 'object') return [];

  const fields = value as Record<string, unknown>;
  const problems = (schema.required ?? []).filter((name) => !(name in fields)).map((name) => `${at}.${name}: немає у відповіді`);
  for (const [name, field] of Object.entries(fields)) {
    const known = schema.properties?.[name];
    const extra = schema.additionalProperties;
    if (known) problems.push(...check(known, field, `${at}.${name}`));
    else if (!extra) problems.push(`${at}.${name}: немає в описі`);
    else if (extra !== true) problems.push(...check(extra, field, `${at}.${name}`));
  }
  return problems;
}

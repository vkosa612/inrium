// Записує опис API у `openapi.json`. Працює зі зібраного `dist` (опис полів додає плагін під час `nest build`),
// без бази даних і без справжніх секретів: `preview` не створює сервісів.
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');

const placeholder = 'openapi-export-placeholder-0123456789abcdef';
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://openapi:openapi@127.0.0.1:1/openapi',
  POSTGRES_USER: 'openapi',
  POSTGRES_PASSWORD: 'openapi',
  POSTGRES_DB: 'openapi',
  CORS_ORIGIN: 'http://localhost:3000',
  SITE_URL: 'http://localhost:3000',
  JWT_ACCESS_SECRET: `${placeholder}-access`,
  JWT_REFRESH_SECRET: `${placeholder}-refresh`,
  CSRF_SECRET: `${placeholder}-csrf`,
  INTERNAL_API_SECRET: `${placeholder}-internal`,
});

const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module');
const { createFastifyAdapter } = require('../dist/app.setup');
const { API_PREFIX } = require('../dist/common/constants');
const { createOpenApiDocument } = require('../dist/openapi');

// Порядок значень у плагіна залежить від порядку перевірки типів; сортуємо, щоб файл мінявся лише разом з описом.
const sortEnums = (key, value) => (key === 'enum' && Array.isArray(value) ? [...value].sort() : value);

async function main() {
  const app = await NestFactory.create(AppModule, createFastifyAdapter(0), { logger: false, preview: true, abortOnError: false });
  app.setGlobalPrefix(API_PREFIX);
  writeFileSync(join(__dirname, '../openapi.json'), `${JSON.stringify(createOpenApiDocument(app), sortEnums, 2)}\n`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);

import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { ACCESS_COOKIE } from './common/security/security.constants';

type Responses = NonNullable<OpenAPIObject['paths'][string]['get']>['responses'];
type JsonResponse = { content?: Record<string, { schema?: object }> };

/** Опис API. З нього генеруються `openapi.json` і типи сайту: `pnpm api:types`. */
export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('INRIUM API')
    .setDescription('INRIUM — платформа для настільних рольових ігор')
    .setVersion('0.1.0')
    .addCookieAuth(ACCESS_COOKIE)
    .build();

  const document = SwaggerModule.createDocument(app, config);
  for (const path of Object.values(document.paths)) {
    for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
      if (path[method]) describeEnvelope(path[method].responses);
    }
  }
  return document;
}

/** Контролери описують лише `data`; обгортку додає `ResponseInterceptor` до всіх відповідей, крім 204. */
function describeEnvelope(responses: Responses): void {
  for (const [status, response] of Object.entries(responses)) {
    if (!status.startsWith('2') || status === '204') continue;
    const json = response as JsonResponse;
    const data = json.content?.['application/json']?.schema;
    json.content = {
      'application/json': {
        schema: {
          type: 'object',
          properties: {
            success: { type: 'boolean', enum: [true] },
            ...(data && { data }),
            timestamp: { type: 'string', format: 'date-time' },
          },
          required: ['success', ...(data ? ['data'] : []), 'timestamp'],
        },
      },
    };
  }
}

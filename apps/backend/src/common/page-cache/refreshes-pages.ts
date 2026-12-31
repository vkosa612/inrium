import { CallHandler, ExecutionContext, Injectable, NestInterceptor, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { Observable, mergeMap } from 'rxjs';
import { PageCacheService, type PageCacheTag } from './page-cache.service';

const REFRESHES_PAGES_KEY = 'refreshesPages';

/**
 * Які публічні сторінки змінюють успішні POST/PUT/PATCH/DELETE контролера.
 * На методі перекриває значення класу; `@RefreshesPages()` без міток — дія не змінює публічних даних.
 */
export const RefreshesPages = (...tags: PageCacheTag[]) => SetMetadata(REFRESHES_PAGES_KEY, tags);

@Injectable()
export class RefreshesPagesInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly pageCache: PageCacheService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const { method } = context.switchToHttp().getRequest<FastifyRequest>();
    if (method === 'GET' || method === 'HEAD') return next.handle();

    const tags = this.reflector.getAllAndOverride<PageCacheTag[] | undefined>(REFRESHES_PAGES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!tags?.length) return next.handle();

    // Чекаємо скидання до відповіді: автор, який одразу відкриє сторінку, має побачити нову версію.
    return next.handle().pipe(
      mergeMap(async (data: unknown) => {
        await this.pageCache.refresh(tags);
        return data;
      }),
    );
  }
}

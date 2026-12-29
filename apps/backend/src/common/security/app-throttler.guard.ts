import { ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { FastifyRequest } from 'fastify';
import { isInternalRequest } from './internal-request';
import { SecurityConfigService } from './security-config.service';

/**
 * Ліміт за IP для запитів клієнтів. Серверний рендер Next.js звертається до API з однієї адреси
 * за ВСІХ відвідувачів, тож спільний лічильник перетворював навантаження на помилки сторінок.
 * Самі сторінки обмежує nginx (docker/nginx/nginx.conf.example).
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  @Inject(SecurityConfigService)
  private readonly security!: SecurityConfigService;

  protected async shouldSkip(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    return isInternalRequest(request.headers, this.security.internalApiSecret);
  }
}

import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { RateLimitService } from './rate-limit.service';

const ACCOUNT_LIMIT_KEY = 'accountLimit';
const WINDOW_MS = 60_000;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Скільки будь-яких змін на хвилину може зробити один акаунт. */
export const DEFAULT_WRITES_PER_MINUTE = 120;

interface AccountLimitOptions {
  /** Маршрути з однаковою назвою мають спільний лічильник. */
  name: string;
  perMinute: number;
}

/** Суворіший ліміт для окремої дії (на акаунт, додатково до загального). */
export const AccountLimit = (name: string, perMinute: number) =>
  SetMetadata(ACCOUNT_LIMIT_KEY, { name, perMinute } satisfies AccountLimitOptions);

/**
 * Ліміт змін на акаунт, а не на IP: люди за однією адресою (клуб, офіс) не заважають одне одному,
 * а зміна IP не обходить ліміт. Має стояти ПІСЛЯ JwtAuthGuard. Анонімні дії обмежує AuthService за IP.
 */
@Injectable()
export class AccountLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rateLimit: RateLimitService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<FastifyRequest & { user?: { id?: string } }>();
    const userId = request.user?.id;
    if (!userId || SAFE_METHODS.has(request.method.toUpperCase())) return true;

    this.rateLimit.consume(`write:${userId}`, DEFAULT_WRITES_PER_MINUTE, WINDOW_MS);

    const own = this.reflector.get<AccountLimitOptions | undefined>(ACCOUNT_LIMIT_KEY, context.getHandler());
    if (own) this.rateLimit.consume(`write:${own.name}:${userId}`, own.perMinute, WINDOW_MS);
    return true;
  }
}

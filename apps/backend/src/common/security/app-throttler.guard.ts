import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { timingSafeEqual } from 'crypto';
import type { FastifyRequest } from 'fastify';

const INTERNAL_HEADER = 'x-inrium-internal';
const CLIENT_IP_HEADER = 'x-inrium-client-ip';
const IP_PATTERN = /^(?:\d{1,3}\.){3}\d{1,3}$|^[0-9a-fA-F:]+$/;

function headerValue(req: FastifyRequest, name: string): string | undefined {
  const raw = req.headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function secretsEqual(actual: string, expected: string): boolean {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function isTrustedInternalRequest(req: FastifyRequest): boolean {
  const expected = process.env.INTERNAL_SSR_SECRET ?? '';
  if (expected.length < 16) return false;
  const provided = headerValue(req, INTERNAL_HEADER);
  return Boolean(provided && secretsEqual(provided, expected));
}

export function resolveThrottleTracker(req: FastifyRequest): string {
  if (isTrustedInternalRequest(req)) {
    const clientIp = headerValue(req, CLIENT_IP_HEADER);
    if (clientIp && IP_PATTERN.test(clientIp)) return `client:${clientIp}`;
    return `internal:${req.ip || 'ssr'}`;
  }
  return `ip:${req.ip || 'unknown'}`;
}

export function isPublicReadRequest(context: ExecutionContext): boolean {
  const req = context.switchToHttp().getRequest<FastifyRequest>();
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const path = (req.url ?? '').split('?')[0];
  if (path.startsWith('/api/auth')) return false;
  return true;
}

@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, unknown>): Promise<string> {
    return resolveThrottleTracker(req as unknown as FastifyRequest);
  }
}

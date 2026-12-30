import { NextResponse, type NextRequest } from 'next/server';

function splitForwarded(value: string | null): string[] {
  return (value ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

/** IP клієнта лише з довіреної конфігурації проксі. Довільний X-Forwarded-For від браузера не беремо як є. */
function verifiedClientIp(request: NextRequest): string | undefined {
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? '0');
  const chain = splitForwarded(request.headers.get('x-forwarded-for'));
  if (hops > 0) {
    if (chain.length >= hops) return chain[chain.length - hops];
    return request.headers.get('x-real-ip')?.trim() || undefined;
  }
  // Пряме з'єднання: правий hop — адреса, яку бачить Next.js, а не підставлений клієнтом лівий hop.
  if (chain.length > 0) return chain[chain.length - 1];
  return request.headers.get('x-real-ip')?.trim() || undefined;
}

export function middleware(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete('x-inrium-internal');
  headers.delete('x-inrium-client-ip');
  headers.delete('x-inrium-verified-ip');
  const clientIp = verifiedClientIp(request);
  if (clientIp) headers.set('x-inrium-verified-ip', clientIp);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};

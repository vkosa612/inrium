import { createHash, timingSafeEqual } from 'node:crypto';
import { revalidatePath, revalidateTag } from 'next/cache';
import { CACHE_TAGS, type CacheTag } from '@/lib/cache-tags';
import { INTERNAL_KEY_HEADER, internalApiSecret } from '@/lib/http';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Сигнал від backend: дані змінились. nginx закриває /internal/ зовні, секрет перевіряється завжди. */
export async function POST(request: Request): Promise<Response> {
  const secret = internalApiSecret();
  const provided = request.headers.get(INTERNAL_KEY_HEADER);
  if (!secret || !provided || !timingSafeEqual(digest(provided), digest(secret))) {
    return new Response(null, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as { tags?: unknown; all?: unknown } | null;
  if (body?.all === true) {
    revalidatePath('/', 'layout');
    return Response.json({ ok: true });
  }

  const tags = Array.isArray(body?.tags) ? body.tags : [];
  if (tags.length === 0 || !tags.every((tag) => CACHE_TAGS.includes(tag as CacheTag))) {
    return Response.json({ ok: false }, { status: 400 });
  }
  for (const tag of tags as CacheTag[]) revalidateTag(tag);
  return Response.json({ ok: true });
}

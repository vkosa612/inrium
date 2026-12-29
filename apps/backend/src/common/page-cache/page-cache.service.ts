import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { INTERNAL_KEY_HEADER } from '../security/internal-request';

/** Мітки кешу frontend. Той самий перелік — у apps/frontend/src/lib/cache-tags.ts. */
export type PageCacheTag =
  | 'content'
  | 'systems'
  | 'games'
  | 'communities'
  | 'users'
  | 'home'
  | 'appearance';

const TIMEOUT_MS = 1_500;
const RETRY_DELAY_MS = 5_000;

/** Повідомляє Next.js, які публічні сторінки застаріли після зміни даних. */
@Injectable()
export class PageCacheService {
  private readonly logger = new Logger(PageCacheService.name);
  private readonly url?: string;
  private readonly secret?: string;

  constructor(config: ConfigService) {
    const base = config.get<string>('FRONTEND_INTERNAL_URL')?.trim().replace(/\/$/, '');
    this.secret = config.get<string>('INTERNAL_API_SECRET') || undefined;
    this.url = base ? `${base}/internal/revalidate` : undefined;
  }

  /**
   * Не кидає помилок: дані вже збережено, а сторінка й без сигналу оновиться за терміном кешу.
   * Після збою робить одну повторну спробу у фоні.
   */
  async refresh(tags: PageCacheTag[]): Promise<void> {
    if (!this.url || !this.secret || tags.length === 0) return;
    if (await this.send(tags)) return;
    setTimeout(() => void this.send(tags), RETRY_DELAY_MS).unref();
  }

  private async send(tags: PageCacheTag[]): Promise<boolean> {
    try {
      const res = await fetch(this.url as string, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [INTERNAL_KEY_HEADER]: this.secret as string },
        body: JSON.stringify({ tags }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) return true;
      this.logger.warn(`Кеш сторінок не скинуто (${tags.join(', ')}): HTTP ${res.status}`);
    } catch (err) {
      this.logger.warn(`Кеш сторінок не скинуто (${tags.join(', ')}): ${(err as Error).message}`);
    }
    return false;
  }
}

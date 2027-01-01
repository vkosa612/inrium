import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EmailDeliveryStatus,
  GameEventType,
  Prisma,
  UserStatus,
  type GameEvent,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService, escapeHtml, type MailMessage } from '../email/email.service';
import { composeGameEmail, DELIVERY_SELECT, type EmailContent } from './game-email-content';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Пауза перед листом: заявки збираються в один лист, а дату майстер може встигнути виправити. */
const SEND_DELAY_MS: Partial<Record<GameEventType, number>> = {
  [GameEventType.APPLICATION_SUBMITTED]: 5 * MINUTE,
  [GameEventType.GAME_RESCHEDULED]: 5 * MINUTE,
  [GameEventType.APPLICATION_APPROVED]: 0,
  [GameEventType.APPLICATION_REJECTED]: 0,
  [GameEventType.PLAYER_REMOVED]: 0,
  [GameEventType.GAME_CANCELLED]: 0,
  [GameEventType.GAME_APPROVED]: 0,
  [GameEventType.GAME_RETURNED]: 0,
  [GameEventType.GAME_REMOVED]: 0,
};

const POLL_MS = 10 * SECOND;
const RETRY_DELAYS_MS = [MINUTE, 5 * MINUTE, 30 * MINUTE, 2 * HOUR, 12 * HOUR];
const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;
/** Довше за всі таймаути SMTP разом. */
const LOCK_MINUTES = 5;
/** Старіший лист уже не новина: наприклад, пошту вимикали на кілька днів. */
const MAX_AGE_MS = DAY;

const KEEP_DELIVERIES_MS = 30 * DAY;
const KEEP_NOTIFICATIONS_MS = 180 * DAY;

interface ClaimedDelivery {
  id: string;
  attempts: number;
  createdAt: Date;
}

/**
 * Листи про ігри. Черга лежить у Postgres і поповнюється в транзакції самої дії, тому перезапуск
 * нічого не губить. Після аварії під час відправлення лист може прийти двічі, але не зникне.
 */
@Injectable()
export class GameEmailsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(GameEmailsService.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  private stopping = false;
  private lastCleanup = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    // Автотести викликають runOnce самі, щоб не залежати від часу.
    if (this.config.get<string>('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => this.tick(), POLL_MS);
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    clearInterval(this.timer);
    await this.running;
  }

  private tick(): void {
    if (this.running) return;
    this.running = this.work()
      .catch((err: unknown) => this.logger.error(`Черга листів: ${err instanceof Error ? err.message : 'помилка'}`))
      .finally(() => {
        this.running = undefined;
      });
  }

  private async work(): Promise<void> {
    if (Date.now() - this.lastCleanup > DAY) {
      await this.cleanUp();
      this.lastCleanup = Date.now();
    }
    await this.runOnce();
  }

  /**
   * Ставить листи в чергу; повертає отримувач → лист. Викликати, поки гру заблоковано.
   * Подія того самого типу долучається до листа, який ще чекає і зараз не надсилається.
   */
  async enqueue(
    tx: Prisma.TransactionClient,
    { type, gameId }: Pick<GameEvent, 'type' | 'gameId'>,
    recipientIds: string[],
  ): Promise<Map<string, string>> {
    const delay = SEND_DELAY_MS[type];
    if (delay === undefined || !this.email.isConfigured()) return new Map();

    const waiting = delay
      ? await tx.$queryRaw<Array<{ id: string; recipientId: string }>>`
          SELECT id, "recipientId" FROM "EmailDelivery"
          WHERE "gameId" = ${gameId} AND "recipientId" IN (${Prisma.join(recipientIds)})
            AND type = ${type}::"GameEventType" AND status = 'PENDING' AND "lockedUntil" IS NULL
          FOR UPDATE`
      : [];
    const deliveries = new Map(waiting.map((d) => [d.recipientId, d.id]));

    const created = await tx.emailDelivery.createManyAndReturn({
      data: recipientIds
        .filter((id) => !deliveries.has(id))
        .map((recipientId) => ({ recipientId, gameId, type, sendAfter: new Date(Date.now() + delay) })),
      select: { id: true, recipientId: true },
    });
    for (const d of created) deliveries.set(d.recipientId, d.id);
    return deliveries;
  }

  /** Надсилає всі листи, яким настав час. Кілька процесів одночасно той самий лист не візьмуть. */
  async runOnce(): Promise<void> {
    if (!this.email.isConfigured()) return;
    while (!this.stopping) {
      const delivery = await this.claim();
      if (!delivery) return;
      if (!(await this.process(delivery))) return;
    }
  }

  private async claim(): Promise<ClaimedDelivery | undefined> {
    const [delivery] = await this.prisma.$queryRaw<ClaimedDelivery[]>`
      UPDATE "EmailDelivery"
      SET attempts = attempts + 1,
          "lockedUntil" = (now() AT TIME ZONE 'UTC') + make_interval(mins => ${LOCK_MINUTES}::int)
      WHERE id = (
        SELECT id FROM "EmailDelivery"
        WHERE status = 'PENDING'
          AND "sendAfter" <= (now() AT TIME ZONE 'UTC')
          AND ("lockedUntil" IS NULL OR "lockedUntil" < (now() AT TIME ZONE 'UTC'))
        ORDER BY "sendAfter"
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, attempts, "createdAt"`;
    return delivery;
  }

  /** false — поштовий сервер недоступний, решту листів цього разу не пробуємо. */
  private async process(delivery: ClaimedDelivery): Promise<boolean> {
    if (delivery.attempts > MAX_ATTEMPTS) {
      await this.finish(delivery, { status: EmailDeliveryStatus.FAILED });
      return true;
    }

    const message = await this.compose(delivery);
    if (!message) {
      await this.finish(delivery, { status: EmailDeliveryStatus.SKIPPED });
      return true;
    }

    const result = await this.email.deliver(message, delivery.id);
    if (result.status === 'SENT') {
      await this.finish(delivery, { status: EmailDeliveryStatus.SENT, lastError: null });
      return true;
    }

    const retryDelay = result.status === 'RETRY' ? RETRY_DELAYS_MS[delivery.attempts - 1] : undefined;
    await this.finish(delivery, {
      lastError: result.code,
      ...(retryDelay === undefined
        ? { status: EmailDeliveryStatus.FAILED }
        : { sendAfter: new Date(Date.now() + retryDelay) }),
    });
    return !(result.status === 'RETRY' && result.serverDown);
  }

  /** Номер спроби в умові: якщо лист уже забрав інший процес, його результат не перезаписуємо. */
  private async finish(
    { id, attempts }: ClaimedDelivery,
    data: Prisma.EmailDeliveryUpdateManyMutationInput,
  ): Promise<void> {
    await this.prisma.emailDelivery.updateMany({
      where: { id, attempts },
      data: { ...data, lockedUntil: null },
    });
  }

  private async compose({ id, createdAt }: ClaimedDelivery): Promise<MailMessage | null> {
    if (Date.now() - createdAt.getTime() > MAX_AGE_MS) return null;
    const details = await this.prisma.emailDelivery.findUnique({ where: { id }, select: DELIVERY_SELECT });
    if (!details) return null;

    const { email, status, emailVerified, gameEmailsEnabled } = details.recipient;
    if (status !== UserStatus.ACTIVE || !emailVerified || !gameEmailsEnabled) return null;

    const content = composeGameEmail(details);
    return content && this.toMessage(email, content);
  }

  private toMessage(to: string, { subject, body, linkLabel, path }: EmailContent): MailMessage {
    const site = this.email.getSiteUrl();
    const url = `${site}${path}`;
    const settingsUrl = `${site}/profile#game-emails`;
    const html = body.split('\n').map((line) => `<p>${escapeHtml(line)}</p>`).join('');
    return {
      to,
      subject: `${subject} — INRIUM`,
      text: `${body}\n\n${linkLabel}: ${url}\n\nВимкнути листи про ігри: ${settingsUrl}`,
      html:
        `${html}<p><a href="${escapeHtml(url)}">${linkLabel}</a></p>` +
        `<p><small><a href="${escapeHtml(settingsUrl)}">Вимкнути листи про ігри</a></small></p>`,
    };
  }

  async cleanUp(): Promise<void> {
    await this.prisma.emailDelivery.deleteMany({
      where: {
        status: { not: EmailDeliveryStatus.PENDING },
        createdAt: { lt: new Date(Date.now() - KEEP_DELIVERIES_MS) },
      },
    });
    await this.prisma.notification.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - KEEP_NOTIFICATIONS_MS) } },
    });
  }
}

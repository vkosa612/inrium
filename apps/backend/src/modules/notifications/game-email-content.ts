import { GameApplicationStatus, GameEventType, GameReviewStatus, GameStatus, type Prisma } from '@prisma/client';
import { formatKyivDateTime } from '@inrium/shared';
import { isPublicGame } from '../games/game-visibility';
import { notificationPath } from './notification-path';

/** Усе, з чого складається лист. Читається в момент відправлення, тож стан гри й заявок поточний. */
export const DELIVERY_SELECT = {
  type: true,
  recipient: { select: { id: true, email: true, status: true, emailVerified: true, gameEmailsEnabled: true } },
  game: {
    select: {
      id: true,
      slug: true,
      title: true,
      status: true,
      reviewStatus: true,
      removedAt: true,
      startsAt: true,
      masterId: true,
      applications: {
        where: { status: { in: [GameApplicationStatus.PENDING, GameApplicationStatus.APPROVED] } },
        select: { userId: true },
      },
    },
  },
  notifications: {
    select: { event: { select: { data: true, application: { select: { status: true } } } } },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.EmailDeliverySelect;

export type DeliveryDetails = Prisma.EmailDeliveryGetPayload<{ select: typeof DELIVERY_SELECT }>;

export interface EmailContent {
  subject: string;
  body: string;
  linkLabel: string;
  path: string;
}

const RECRUITMENT_STATUSES: GameStatus[] = [GameStatus.OPEN, GameStatus.FULL];

const DECISIONS: Partial<Record<GameEventType, { status: GameApplicationStatus; subject: string; body: string }>> = {
  [GameEventType.APPLICATION_APPROVED]: {
    status: GameApplicationStatus.APPROVED,
    subject: 'Вашу заявку схвалено',
    body: 'Майстер схвалив вашу заявку на гру',
  },
  [GameEventType.APPLICATION_REJECTED]: {
    status: GameApplicationStatus.REJECTED,
    subject: 'Вашу заявку відхилено',
    body: 'Майстер відхилив вашу заявку на гру',
  },
  [GameEventType.PLAYER_REMOVED]: {
    status: GameApplicationStatus.REMOVED,
    subject: 'Вас виключено з гри',
    body: 'Майстер виключив вас із гри',
  },
};

const minutes = (date: Date) => Math.floor(date.getTime() / 60_000);

/**
 * Текст листа або null, якщо він уже неактуальний: рішення змінилося, дату повернули, гру скасовано.
 * Чужих повідомлень і причин у листі немає, лише на сайті: інакше через нас можна було б розсилати що завгодно.
 */
export function composeGameEmail({ type, recipient, game, notifications }: DeliveryDetails): EmailContent | null {
  const title = `«${game.title.replace(/\s+/g, ' ')}»`;
  const isMaster = game.masterId === recipient.id;
  const path = notificationPath(type, game, isMaster);
  const when = `Початок: ${formatKyivDateTime(game.startsAt?.toISOString())}.`;

  if (type === GameEventType.GAME_CANCELLED) {
    return { subject: `Гру ${title} скасовано`, body: `Гру ${title} скасовано.`, linkLabel: 'Докладніше', path };
  }
  if (type === GameEventType.GAME_REMOVED) {
    return {
      subject: `Гру ${title} прибрано з сайту`,
      body: `Модератор прибрав гру ${title} з сайту. Причину видно у ваших сповіщеннях.`,
      linkLabel: 'Мої ігри',
      path,
    };
  }
  if (game.status === GameStatus.CANCELLED || game.removedAt) return null;

  if (type === GameEventType.GAME_APPROVED) {
    if (!isPublicGame(game)) return null;
    return {
      subject: `Гру ${title} опубліковано`,
      body: `Модератор перевірив гру ${title}. Вона вже на сайті.`,
      linkLabel: 'Сторінка гри',
      path,
    };
  }

  if (type === GameEventType.GAME_RETURNED) {
    if (game.reviewStatus !== GameReviewStatus.RETURNED) return null;
    return {
      subject: `Гру ${title} повернено на доопрацювання`,
      body: `Модератор повернув гру ${title}. Причину видно на сторінці редагування.`,
      linkLabel: 'Виправити гру',
      path,
    };
  }

  if (type === GameEventType.APPLICATION_SUBMITTED) {
    const pending = notifications.filter(
      ({ event }) => event?.application?.status === GameApplicationStatus.PENDING,
    ).length;
    if (!pending) return null;
    return {
      subject: `Нові заявки на гру ${title}`,
      body: `Нових заявок на гру ${title}: ${pending}.`,
      linkLabel: 'Переглянути заявки',
      path,
    };
  }

  if (type === GameEventType.GAME_RESCHEDULED) {
    const { previousStartsAt } = (notifications[0]?.event?.data ?? {}) as { previousStartsAt?: string | null };
    const before = previousStartsAt ? minutes(new Date(previousStartsAt)) : null;
    const now = game.startsAt ? minutes(game.startsAt) : null;
    const takesPart = isMaster || game.applications.some(({ userId }) => userId === recipient.id);
    if (!notifications.length || before === now || !takesPart) return null;
    if (!RECRUITMENT_STATUSES.includes(game.status)) return null;
    return {
      subject: `Змінився час гри ${title}`,
      body: [
        `Майстер змінив час гри ${title}.`,
        previousStartsAt && `Було: ${formatKyivDateTime(previousStartsAt)}.`,
        game.startsAt ? `Стало: ${formatKyivDateTime(game.startsAt.toISOString())}.` : 'Нова дата уточнюється.',
      ].filter(Boolean).join('\n'),
      linkLabel: 'Сторінка гри',
      path,
    };
  }

  const decision = DECISIONS[type];
  if (!decision || notifications.at(-1)?.event?.application?.status !== decision.status) return null;
  return {
    subject: `${decision.subject}: ${title}`,
    body: `${decision.body} ${title}.${type === GameEventType.APPLICATION_APPROVED ? `\n${when}` : ''}`,
    linkLabel: 'Мої заявки',
    path,
  };
}

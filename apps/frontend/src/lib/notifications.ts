import { formatKyivDateTime } from '@inrium/shared';
import type { NotificationItem } from '@/lib/api';

/** Текст сповіщення. Лист про ту саму подію складає backend. */
export function notificationText(item: NotificationItem): string {
  const game = `«${item.gameTitle}»`;
  const player = item.playerName ?? 'Видалений користувач';
  switch (item.type) {
    case 'APPLICATION_SUBMITTED':
      return `Нова заявка на гру ${game}: ${player}`;
    case 'APPLICATION_WITHDRAWN':
      return `Заявку на гру ${game} відкликано: ${player}`;
    case 'APPLICATION_APPROVED':
      return `Вашу заявку на гру ${game} схвалено`;
    case 'APPLICATION_REJECTED':
      return `Вашу заявку на гру ${game} відхилено`;
    case 'PLAYER_REMOVED':
      return `Вас виключено з гри ${game}`;
    case 'GAME_RESCHEDULED':
      return item.startsAt
        ? `Гру ${game} перенесено на ${formatKyivDateTime(item.startsAt)}`
        : `Дату гри ${game} знято, нова уточнюється`;
    case 'GAME_CANCELLED':
      return `Гру ${game} скасовано`;
    case 'GAME_APPROVED':
      return `Гру ${game} перевірено, вона вже на сайті`;
    case 'GAME_RETURNED':
      return `Модератор повернув гру ${game} на доопрацювання`;
    case 'GAME_REMOVED':
      return `Модератор прибрав гру ${game} з сайту`;
    default:
      return `Зміни у грі ${game}`;
  }
}

/** «99+», щоб великий лічильник не розсував шапку. */
export function unreadBadge(count: number): string {
  return count > 99 ? '99+' : String(count);
}

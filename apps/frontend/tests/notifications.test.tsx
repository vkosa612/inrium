import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { NotificationItem, NotificationType } from '@/lib/api';
import { notificationText, unreadBadge } from '@/lib/notifications';

const state = vi.hoisted(() => ({ user: null as unknown, unread: 0 }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: state.user, isLoading: false, logout: async () => {} }) }));
vi.mock('@/context/NotificationsContext', () => ({ useNotifications: () => ({ unread: state.unread, setUnread: () => {} }) }));
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: () => {} }) }));

import Header from '@/components/Header';

const item = (type: NotificationType, extra: Partial<NotificationItem> = {}): NotificationItem => ({
  id: 'n', type, gameTitle: 'Прокляття Страда', communityName: null, itemTitle: null, playerName: 'Олена', previousStartsAt: null, startsAt: null, reason: null,
  url: '/my/applications', readAt: null, createdAt: '2027-01-10T10:00:00.000Z', ...extra,
});

describe('текст сповіщення', () => {
  it.each([
    ['APPLICATION_SUBMITTED', 'Нова заявка на гру «Прокляття Страда»: Олена'],
    ['APPLICATION_WITHDRAWN', 'Заявку на гру «Прокляття Страда» відкликано: Олена'],
    ['APPLICATION_APPROVED', 'Вашу заявку на гру «Прокляття Страда» схвалено'],
    ['APPLICATION_REJECTED', 'Вашу заявку на гру «Прокляття Страда» відхилено'],
    ['PLAYER_REMOVED', 'Вас виключено з гри «Прокляття Страда»'],
    ['GAME_CANCELLED', 'Гру «Прокляття Страда» скасовано'],
  ] as const)('%s', (type, text) => {
    expect(notificationText(item(type))).toBe(text);
  });

  it('перенесення показує нову дату або те, що її зняли', () => {
    expect(notificationText(item('GAME_RESCHEDULED', { startsAt: '2027-01-16T12:00:00.000Z' }))).toContain('16 січня 2027 р. о 14:00 за Києвом');
    expect(notificationText(item('GAME_RESCHEDULED'))).toContain('уточнюється');
  });

  it('без імені гравця (акаунт видалено) не показує null', () => {
    expect(notificationText(item('APPLICATION_WITHDRAWN', { playerName: null }))).toContain('Видалений користувач');
  });
});

describe('дзвіночок у шапці', () => {
  const header = (user: unknown, unread: number) => {
    Object.assign(state, { user, unread });
    return renderToStaticMarkup(<Header />);
  };
  const player = { id: 'u', email: 'u@x', displayName: 'Гравець', role: 'PLAYER', status: 'ACTIVE', avatarUrl: null };

  it('гість його не бачить, користувач бачить кількість', () => {
    expect(header(null, 0)).not.toContain('/my/notifications');
    expect(header(player, 0)).not.toContain('bell__count');
    expect(header(player, 3)).toContain('непрочитаних: 3');
  });

  it('великий лічильник скорочується', () => {
    expect(unreadBadge(99)).toBe('99');
    expect(unreadBadge(100)).toBe('99+');
  });
});

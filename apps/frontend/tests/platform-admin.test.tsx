import { describe, expect, it } from 'vitest';
import type { AdminAction, AuthUser, MyGameItem, NotificationItem } from '@/lib/api';
import { actionDetails, ACTION_LABEL } from '@/lib/admin-actions';
import { managedGameState } from '@/lib/game-labels';
import { userMenuLinks } from '@/lib/navigation';
import { notificationText } from '@/lib/notifications';

const user = (extra: Partial<AuthUser> = {}) =>
  ({ id: 'u', email: 'u@x', displayName: 'Олена', role: 'PLAYER', status: 'ACTIVE', avatarUrl: null, ...extra }) as AuthUser;
const labels = (extra?: Partial<AuthUser>) => userMenuLinks(user(extra)).map((l) => l.label);

describe('меню користувача', () => {
  it('права додають посилання незалежно від ролі', () => {
    expect(labels()).toEqual(['Профіль', 'Мої заявки', 'Мої спільноти']);
    expect(labels({ isModerator: true, isAuthor: true })).toEqual(['Профіль', 'Мої заявки', 'Мої спільноти', 'Мої статті', 'Модерація']);
  });

  it('майстер без ролі далі бачить свої ігри, адмін усе потрібне', () => {
    expect(labels({ hasGames: true })).toContain('Мої ігри');
    expect(labels({ role: 'ADMIN' })).toEqual(['Профіль', 'Мої заявки', 'Мої спільноти', 'Мої ігри', 'Модерація', 'Адмінка']);
  });
});

describe('стан гри в «Моїх іграх»', () => {
  const state = (extra: Partial<MyGameItem>) =>
    managedGameState({ status: 'OPEN', reviewStatus: 'APPROVED', reviewReason: null, removedAt: null, removedReason: null, ...extra }).label;

  it.each([
    [{}, 'Відкрита'],
    [{ reviewStatus: 'PENDING' }, 'На перевірці'],
    [{ status: 'DRAFT', reviewStatus: 'RETURNED' }, 'Потрібні правки'],
    [{ status: 'CANCELLED', removedAt: '2026-12-30T10:00:00.000Z' }, 'Прибрана модератором'],
    [{ status: 'CANCELLED', reviewStatus: 'PENDING' }, 'Скасована'],
  ] as const)('%j → %s', (extra, label) => {
    expect(state(extra as Partial<MyGameItem>)).toBe(label);
  });
});

it.each([
  ['GAME_APPROVED', 'Гру «Прокляття» перевірено, вона вже на сайті'],
  ['GAME_RETURNED', 'Модератор повернув гру «Прокляття» на доопрацювання'],
  ['GAME_REMOVED', 'Модератор прибрав гру «Прокляття» з сайту'],
] as const)('сповіщення %s', (type, text) => {
  expect(notificationText({ type, gameTitle: 'Прокляття' } as NotificationItem)).toBe(text);
});

describe('журнал дій', () => {
  const action = (extra: Partial<AdminAction>) => ({ type: 'ROLE_CHANGED', before: null, after: null, ...extra }) as AdminAction;

  it('кожен тип має підпис, зміни описані словами', () => {
    expect(Object.values(ACTION_LABEL).every(Boolean)).toBe(true);
    expect(actionDetails(action({ before: { role: 'PLAYER' }, after: { role: 'ADMIN' } }))).toEqual(['Гравець → Адміністратор']);
    expect(actionDetails(action({ type: 'GAME_EDITED', before: { title: 'А', maxPlayers: null }, after: { title: 'Б', maxPlayers: 4 } }))).toEqual([
      'Назва: А → Б', 'Місць: немає → 4',
    ]);
    expect(actionDetails(action({ type: 'GAME_EDITED', before: { description: 'x' }, after: { description: 'y' } }))).toEqual(['Опис змінено']);
    expect(actionDetails(action({ type: 'REPORT_ACCEPTED', after: { reports: 3 } }))).toEqual(['Скарг: 3']);
  });
});

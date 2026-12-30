import type { AuthUser } from '@/lib/api';

export interface NavLink {
  label: string;
  href: string;
}

export const MAIN_NAV: NavLink[] = [
  { label: 'Ігри', href: '/games' },
  { label: 'Системи', href: '/systems' },
  { label: 'Новини', href: '/news' },
  { label: 'Статті', href: '/articles' },
  { label: 'Спільноти', href: '/communities' },
  { label: 'Довідка', href: '/help' },
];

/** Лише видимість посилань; доступ перевіряють guards сторінок і backend. */
export function canCreateGames(role: AuthUser['role']): boolean {
  return role === 'GAME_MASTER' || role === 'ADMIN';
}

export function userMenuLinks(role: AuthUser['role']): NavLink[] {
  return [
    { label: 'Профіль', href: '/profile' },
    { label: 'Мої заявки', href: '/my/applications' },
    { label: 'Сповіщення', href: '/my/notifications' },
    ...(canCreateGames(role) ? [{ label: 'Мої ігри', href: '/my/games' }] : []),
    ...(role === 'ADMIN' || role === 'EDITOR' ? [{ label: 'Адмінка', href: '/admin' }] : []),
  ];
}

export function isActivePath(pathname: string | null, href: string): boolean {
  return pathname === href || Boolean(pathname?.startsWith(`${href}/`));
}

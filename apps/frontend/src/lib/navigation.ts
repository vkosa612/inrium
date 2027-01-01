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

export function canModerate(user: Pick<AuthUser, 'role' | 'isModerator'>): boolean {
  return user.role === 'ADMIN' || Boolean(user.isModerator);
}

export function canWriteArticles(user: Pick<AuthUser, 'role' | 'isAuthor'>): boolean {
  return user.role === 'ADMIN' || user.role === 'EDITOR' || Boolean(user.isAuthor);
}

export function userMenuLinks({ role, hasGames, isModerator, isAuthor }: AuthUser): NavLink[] {
  return [
    { label: 'Профіль', href: '/profile' },
    { label: 'Мої заявки', href: '/my/applications' },
    { label: 'Мої спільноти', href: '/my/communities' },
    ...(canCreateGames(role) || hasGames ? [{ label: 'Мої ігри', href: '/my/games' }] : []),
    ...(isAuthor ? [{ label: 'Мої статті', href: '/my/articles' }] : []),
    ...(canModerate({ role, isModerator }) ? [{ label: 'Модерація', href: '/moderation' }] : []),
    ...(role === 'ADMIN' || role === 'EDITOR' ? [{ label: 'Адмінка', href: '/admin' }] : []),
  ];
}

export function isActivePath(pathname: string | null, href: string): boolean {
  return pathname === href || Boolean(pathname?.startsWith(`${href}/`));
}

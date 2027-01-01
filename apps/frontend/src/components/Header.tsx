'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import Avatar from '@/components/Avatar';
import BrandLogo from '@/components/BrandLogo';
import Icon from '@/components/Icon';
import ThemeSwitcher from '@/components/ThemeSwitcher';
import { useNotifications } from '@/context/NotificationsContext';
import { useAuth } from '@/context/AuthContext';
import { roleLabel } from '@/lib/labels';
import { unreadBadge } from '@/lib/notifications';
import { canCreateGames, isActivePath, MAIN_NAV, userMenuLinks } from '@/lib/navigation';

/** Має збігатися з медіазапитом у styles/chrome.css. */
const DESKTOP_QUERY = '(min-width: 1024px)';

interface HeaderProps {
  /** Прозора шапка поверх банера головної; після прокрутки стає суцільною. */
  overlay?: boolean;
}

export default function Header({ overlay = false }: HeaderProps) {
  const { user, isLoading, logout } = useAuth();
  const { unread, moderation } = useNotifications();
  const toModerate = moderation ? moderation.games + moderation.reports : 0;
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const burgerRef = useRef<HTMLButtonElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const userButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!overlay) return;
    const update = () => setScrolled(window.scrollY > 8);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [overlay]);

  // Мобільне меню: Escape, фокус не виходить за межі шапки, сторінка під меню не прокручується.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        burgerRef.current?.focus();
        return;
      }
      if (e.key !== 'Tab' || !headerRef.current) return;
      const items = [...headerRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')]
        .filter((el) => el.offsetParent !== null);
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    const desktop = window.matchMedia(DESKTOP_QUERY);
    const onResize = () => desktop.matches && setMenuOpen(false);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    desktop.addEventListener('change', onResize);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
      desktop.removeEventListener('change', onResize);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setUserMenuOpen(false);
      userButtonRef.current?.focus();
    };
    const onOutside = (e: Event) => {
      if (!userMenuRef.current?.contains(e.target as Node)) setUserMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('focusin', onOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('focusin', onOutside);
    };
  }, [userMenuOpen]);

  function closeMenus() {
    setMenuOpen(false);
    setUserMenuOpen(false);
  }

  async function handleLogout() {
    closeMenus();
    await logout();
    router.push('/');
  }

  const navLinks = MAIN_NAV.map((link) => (
    <Link
      key={link.href}
      href={link.href}
      onClick={closeMenus}
      aria-current={isActivePath(pathname, link.href) ? 'page' : undefined}
      className="site-nav__link"
    >
      {link.label}
    </Link>
  ));

  const accountLinks = user && (
    <>
      {userMenuLinks(user).map((link) => (
        <Link key={link.href} href={link.href} onClick={closeMenus} className="site-menu__link">
          {link.label}
          {link.href === '/moderation' && toModerate > 0 && ` (${toModerate})`}
          {link.href === '/admin' && Boolean(moderation?.communities) && ` (${moderation?.communities})`}
        </Link>
      ))}
      <button type="button" onClick={() => void handleLogout()} className="site-menu__link site-menu__link--danger">
        Вийти
      </button>
    </>
  );

  const createGame = user && canCreateGames(user.role) && (
    <Link href="/my/games/new" onClick={closeMenus} className="btn btn--primary">
      Створити гру <Icon name="plus" size={18} />
    </Link>
  );

  const solid = !overlay || scrolled || menuOpen;

  return (
    <header ref={headerRef} className={`site-header${solid ? '' : ' site-header--overlay'}`}>
      <div className="page-container site-header__bar">
        <BrandLogo onClick={closeMenus} />

        <nav aria-label="Основна навігація" className="site-nav site-header__desktop">{navLinks}</nav>

        <div className="site-header__actions">
          <Link href="/search" onClick={closeMenus} aria-label="Пошук" className="icon-btn"><Icon name="search" /></Link>
          {user && (
            <Link
              href="/my/notifications"
              onClick={closeMenus}
              aria-label={unread ? `Сповіщення, непрочитаних: ${unread}` : 'Сповіщення'}
              className="icon-btn bell"
            >
              <Icon name="bell" />
              {unread > 0 && <span aria-hidden="true" className="bell__count">{unreadBadge(unread)}</span>}
            </Link>
          )}
          <div className="site-header__desktop">
            <ThemeSwitcher />
          </div>

          <div className="site-header__desktop site-header__account">
            {isLoading ? (
              <span className="site-header__skeleton" />
            ) : user ? (
              <>
                <div ref={userMenuRef} className="user-menu">
                  <button
                    ref={userButtonRef}
                    type="button"
                    aria-expanded={userMenuOpen}
                    aria-controls="user-menu"
                    aria-label={`Меню користувача: ${user.displayName}`}
                    onClick={() => setUserMenuOpen((open) => !open)}
                    className="user-chip"
                  >
                    <Avatar name={user.displayName} src={user.avatarUrl} size={34} />
                    <span className="user-chip__text">
                      <span className="user-chip__name">{user.displayName}</span>
                      <span className="user-chip__role">{roleLabel(user.role)}</span>
                    </span>
                    <Icon name="chevronDown" size={16} />
                  </button>
                  <div id="user-menu" hidden={!userMenuOpen} className="user-menu__panel">{accountLinks}</div>
                </div>
                {createGame}
              </>
            ) : (
              <>
                <Link href="/login" className="btn btn--ghost">Увійти</Link>
                <Link href="/register" className="btn btn--primary">Реєстрація</Link>
              </>
            )}
          </div>

          <button
            ref={burgerRef}
            type="button"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label={menuOpen ? 'Закрити меню' : 'Відкрити меню'}
            onClick={() => setMenuOpen((open) => !open)}
            className="icon-btn site-header__burger"
          >
            <Icon name={menuOpen ? 'close' : 'menu'} size={24} />
          </button>
        </div>
      </div>

      <div id="mobile-menu" hidden={!menuOpen} className="mobile-menu">
        <div className="page-container mobile-menu__inner">
          {user && (
            <div className="mobile-menu__user">
              <Avatar name={user.displayName} src={user.avatarUrl} size={44} />
              <span className="user-chip__text">
                <span className="user-chip__name">{user.displayName}</span>
                <span className="user-chip__role">{roleLabel(user.role)}</span>
              </span>
            </div>
          )}
          {createGame}
          {!user && !isLoading && (
            <div className="mobile-menu__auth">
              <Link href="/login" onClick={closeMenus} className="btn btn--ghost">Увійти</Link>
              <Link href="/register" onClick={closeMenus} className="btn btn--primary">Реєстрація</Link>
            </div>
          )}
          <ThemeSwitcher compact />
          <nav aria-label="Мобільна навігація" className="mobile-menu__nav">{navLinks}</nav>
          {accountLinks && <div className="mobile-menu__account">{accountLinks}</div>}
        </div>
      </div>
    </header>
  );
}

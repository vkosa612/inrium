import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser, GameListItem } from '@/lib/api';

const auth = vi.hoisted(() => ({ value: { user: null as unknown, isLoading: false, logout: async () => {} } }));
const api = vi.hoisted(() => ({ home: vi.fn(), blocks: vi.fn(), banner: vi.fn() }));

vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }));
vi.mock('next/navigation', () => ({ usePathname: () => '/games/x', useRouter: () => ({ push: () => {} }) }));
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  apiGetHome: api.home,
  apiGetHomeBlocks: api.blocks,
  apiGetHomeBannerSlides: api.banner,
}));

import HomePage from '@/app/page';
import Header from '@/components/Header';
import { GameCard } from '@/components/home/HomeCards';

const game: GameListItem = {
  id: 'g', slug: 'g', title: 'Тестова гра', description: 'Опис', status: 'OPEN', maxPlayers: 4, approvedCount: 1,
  startsAt: '2026-10-23T16:59:00.000Z', createdAt: '', updatedAt: '',
  master: { id: 'm', displayName: 'Олена', avatarUrl: null }, gameSystem: { id: 's', slug: 's', title: 'D&D 5e' },
};

const emptyHome = {
  featured: [], latestNews: [], latestArticles: [], systems: [], helpItems: [], games: [], communities: [],
  stats: { news: 0, articles: 0, systems: 0, help: 0, games: 0, communities: 0 },
};
const block = (type: string, position: number) => ({ id: type, type, title: `Блок ${type}`, subtitle: null, position, enabled: true });
const page = async () => renderToStaticMarkup(await HomePage());

describe('шапка за ролями', () => {
  const header = (role: AuthUser['role'] | null) => {
    auth.value.user = role && { id: 'u', email: 'u@x', displayName: 'Користувач', role, status: 'ACTIVE', avatarUrl: null };
    return renderToStaticMarkup(<Header />);
  };

  it.each([
    [null, ['/login', '/register'], ['/profile', '/my/games', '/my/games/new', '/admin']],
    ['PLAYER', ['/profile', '/my/applications'], ['/login', '/my/games', '/my/games/new', '/admin']],
    ['GAME_MASTER', ['/profile', '/my/games', '/my/games/new'], ['/login', '/admin']],
    ['EDITOR', ['/profile', '/admin'], ['/login', '/my/games', '/my/games/new']],
    ['ADMIN', ['/profile', '/my/games', '/my/games/new', '/admin'], ['/login']],
  ] as const)('%s', (role, present, absent) => {
    const html = header(role);
    for (const href of present) expect(html).toContain(`href="${href}"`);
    for (const href of absent) expect(html).not.toContain(`href="${href}"`);
    for (const href of ['/games', '/systems', '/news', '/articles', '/communities', '/help', '/search']) expect(html).toContain(`href="${href}"`);
    expect(html).toContain('Тема:');
  });

  it('поточний розділ позначено aria-current', () => {
    expect(header(null)).toMatch(/aria-current="page"[^>]*href="\/games"|href="\/games"[^>]*aria-current="page"/);
  });
});

describe('картка гри', () => {
  it('показує реальні дані за київським часом', () => {
    const html = renderToStaticMarkup(<GameCard game={game} />);
    expect(html).toContain('23 жовтня 2026 р. о 19:59 за Києвом');
    expect(html).toContain('1 / 4 гравців');
    expect(html.match(/<i/g)?.length).toBe(4);
    expect(html.match(/is-taken/g)).toHaveLength(1);
    expect(html).toContain('href="/games/g"');
  });

  it('без системи, дати, ліміту й обкладинки нічого зайвого не вигадує', () => {
    const html = renderToStaticMarkup(<GameCard game={{ ...game, gameSystem: null, startsAt: null, maxPlayers: null }} />);
    expect(html).not.toContain('home-card__band');
    expect(html).not.toContain('<time');
    expect(html).toContain('Дата уточнюється');
    expect(html).toContain('Гравців: 1');
    expect(html).not.toContain('<img');
  });
});

describe('секції головної', () => {
  beforeEach(() => {
    auth.value.user = null;
    api.home.mockResolvedValue({ ...emptyHome, games: [game] });
    api.blocks.mockResolvedValue([block('HELP', 1), block('GAMES', 5), block('LATEST_NEWS', 2)]);
    api.banner.mockResolvedValue([]);
  });

  it('порядок за position, порожні секції не ламають сторінку', async () => {
    const html = await page();
    expect(html.indexOf('Блок LATEST_NEWS')).toBeLessThan(html.indexOf('Блок GAMES'));
    expect(html).toContain('Новин поки немає');
    expect(html).toContain('Статей поки немає');
    expect(html).not.toContain('home-portal__aside');
    expect(html).toContain('Блок HELP');
    expect(html).toContain('Матеріалів довідки поки немає');
  });

  it('усі секції вимкнено → не показує жодної', async () => {
    api.blocks.mockResolvedValue([]);
    expect(await page()).not.toContain('home-section__title');
  });

  it('API недоступний → помилка, а не порожня головна в кеші', async () => {
    api.home.mockRejectedValue(new Error('down'));
    await expect(page()).rejects.toThrow('down');
  });

  it('недоступні лише налаштування → стандартні секції та заглушка банера', async () => {
    api.home.mockResolvedValue(emptyHome);
    for (const fn of [api.blocks, api.banner]) fn.mockRejectedValue(new Error('down'));
    const html = await page();
    expect(html).toContain('Оголошень про ігри поки немає');
    expect(html).toContain('home-banner-fallback');
    expect(html).toContain('home-hero-editorial');
  });

  it('HERO і KITS із БД ігноруються', async () => {
    api.blocks.mockResolvedValue([block('HERO', 0), block('KITS', 1)]);
    const html = await page();
    expect(html).not.toContain('Блок HERO');
    expect(html).not.toContain('Блок KITS');
  });
});

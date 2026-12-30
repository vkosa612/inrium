import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { GameListItem } from '@/lib/api';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, back: () => {} }),
  usePathname: () => '/games',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  apiGetSystems: async () => ({ items: [{ id: 'sys', title: 'D&D 5e' }], total: 1, page: 1, limit: 100, totalPages: 1, hasNextPage: false, hasPrevPage: false }),
}));
vi.mock('@/components/MarkdownEditor', () => ({
  default: ({ value }: { value: string }) => <textarea defaultValue={value} />,
}));

import GameForm from '@/components/games/GameForm';
import CatalogGameCard from '@/components/games/CatalogGameCard';
import GameFilters from '@/components/games/GameFilters';

const paidGame: GameListItem = {
  id: 'g1',
  slug: 'paid-game',
  title: 'Платна гра',
  description: 'Опис платної гри для редагування параметрів.',
  status: 'OPEN',
  maxPlayers: 4,
  approvedCount: 1,
  startsAt: null,
  createdAt: '',
  updatedAt: '',
  isPaid: true,
  priceMinor: 25000,
  currency: 'UAH',
  priceUnit: 'SESSION',
  beginnerFriendly: true,
  master: { id: 'm', displayName: 'Майстер', avatarUrl: null },
  gameSystem: { id: 'sys', slug: 'dnd', title: 'D&D 5e' },
};

describe('форма гри', () => {
  it('створення безкоштовної гри не показує поля оплати', () => {
    const html = renderToStaticMarkup(<GameForm />);
    expect(html).toContain('Основне');
    expect(html).toContain('Набір гравців');
    expect(html).toContain('Вартість');
    expect(html).toContain('Безкоштовна');
    expect(html).toContain('Підходить для новачків');
    expect(html).not.toContain('Одиниця оплати');
  });

  it('редагування відновлює платні параметри і бейдж новачків на картці', () => {
    const html = renderToStaticMarkup(<GameForm initial={paidGame} />);
    expect(html).toContain('value="250"');
    expect(html).toContain('Одиниця оплати');
    expect(html).toContain('checked=""');

    const card = renderToStaticMarkup(<CatalogGameCard game={paidGame} />);
    expect(card).toContain('Для новачків');
    expect(card).toContain('250 грн за сесію');
    expect(card).toContain('1/4');
  });
});

describe('фільтри каталогу', () => {
  it('показує поля фільтрів і кнопку скидання лише за потреби', () => {
    const html = renderToStaticMarkup(<GameFilters systems={[{ id: 'sys', title: 'D&D 5e' }]} />);
    expect(html).toContain('Ігрова система');
    expect(html).toContain('Заповненість');
    expect(html).toContain('Для новачків');
    expect(html).toContain('Фільтри ігор');
  });
});

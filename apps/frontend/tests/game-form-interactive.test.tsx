/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  push: vi.fn(),
  pathname: '/games',
  params: new URLSearchParams(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, back: () => {} }),
  usePathname: () => nav.pathname,
  useSearchParams: () => nav.params,
}));
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  apiGetSystems: async () => ({ items: [], total: 0, page: 1, limit: 100, totalPages: 0, hasNextPage: false, hasPrevPage: false }),
}));
vi.mock('@/components/MarkdownEditor', () => ({
  default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <textarea value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import GameForm from '@/components/games/GameForm';
import GameFilters from '@/components/games/GameFilters';

describe('інтерактив форми і фільтрів', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    nav.push.mockReset();
    nav.params = new URLSearchParams();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('показує поля оплати лише для платної гри і не скидає ціну', async () => {
    await act(async () => {
      root.render(<GameForm />);
    });
    expect(container.querySelector('#game-price')).toBeNull();
    await act(async () => {
      container.querySelector<HTMLInputElement>('#game-paid')!.click();
    });
    const price = container.querySelector<HTMLInputElement>('#game-price')!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(price, '150');
      price.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      container.querySelector<HTMLInputElement>('#game-free')!.click();
    });
    expect(container.querySelector('#game-price')).toBeNull();
    await act(async () => {
      container.querySelector<HTMLInputElement>('#game-paid')!.click();
    });
    expect(container.querySelector<HTMLInputElement>('#game-price')!.value).toBe('150');
  });

  it('фільтр оновлює URL, а скидання очищає параметри', async () => {
    nav.params = new URLSearchParams('isPaid=true');
    await act(async () => {
      root.render(<GameFilters systems={[{ id: 'sys', title: 'D&D 5e' }]} />);
    });
    const paid = container.querySelector<HTMLSelectElement>('select[aria-label="Вартість"]')!;
    await act(async () => {
      paid.value = 'false';
      paid.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(nav.push).toHaveBeenCalledWith('/games?isPaid=false');

    const reset = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Скинути фільтри');
    await act(async () => {
      reset!.click();
    });
    expect(nav.push).toHaveBeenCalledWith('/games');
  });

  it('на мобільному каталозі фільтри відкриваються кнопкою', async () => {
    await act(async () => {
      root.render(<GameFilters systems={[]} />);
    });
    const toggle = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Фільтри ігор' || button.textContent === 'Сховати фільтри');
    expect(toggle).toBeTruthy();
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    await act(async () => {
      toggle!.click();
    });
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
  });
});

import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser, MyGameItem } from '@/lib/api';

const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: session.user, isLoading: false }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, back: () => {} }) }));

import ContentForm from '@/components/admin/ContentForm';
import ManagedGames from '@/components/games/ManagedGames';
import ReasonDialog from '@/components/games/ReasonDialog';
import ReportButton from '@/components/ReportButton';

const as = (extra: Partial<AuthUser> | null) => {
  session.user = extra && { id: 'me', role: 'PLAYER', ...extra };
};
beforeEach(() => as({}));

const game = (extra: Partial<MyGameItem> = {}) =>
  ({
    id: 'g', slug: 'g-slug', title: 'Прокляття', status: 'OPEN', startsAt: null, maxPlayers: 4,
    approvedCount: 1, applicationCount: 1, pendingApplicationCount: 0, master: { id: 'm', displayName: 'Олена' },
    reviewStatus: 'APPROVED', reviewReason: null, removedAt: null, removedReason: null, ...extra,
  }) as MyGameItem;
const render = (extra?: Partial<MyGameItem>, admin = false) =>
  renderToStaticMarkup(<ManagedGames games={[game(extra)]} admin={admin} onChanged={async () => {}} onError={() => {}} />);

describe('картка гри', () => {
  it('посилання на сторінку є лише в гри, яку видно на сайті', () => {
    expect(render()).toContain('href="/games/g-slug"');
    for (const hidden of [
      { reviewStatus: 'PENDING' }, { status: 'DRAFT', reviewStatus: 'RETURNED' },
      { status: 'CANCELLED' }, { status: 'CANCELLED', removedAt: '2026-12-30T10:00:00.000Z' },
    ] as const) {
      expect(render(hidden as Partial<MyGameItem>)).not.toContain('href="/games/g-slug"');
    }
  });

  it('показує причину повернення та прибирання як текст', () => {
    expect(render({ status: 'DRAFT', reviewStatus: 'RETURNED', reviewReason: '<b>Додайте систему</b>' })).toContain(
      '&lt;b&gt;Додайте систему&lt;/b&gt;',
    );
    const removed = render({ status: 'CANCELLED', removedAt: '2026-12-30T10:00:00.000Z', removedReason: 'Реклама' });
    expect(removed).toContain('Реклама');
    expect(removed).not.toContain('Редагувати');
  });

  it('прибрати з сайту може лише адмін і лише видиму гру', () => {
    expect(render()).not.toContain('Прибрати з сайту');
    expect(render({}, true)).toContain('Прибрати з сайту');
    expect(render({ status: 'DRAFT', reviewStatus: null }, true)).not.toContain('Прибрати з сайту');
  });
});

describe('вікно з причиною', () => {
  const dialog = (reason?: 'required' | 'none') =>
    renderToStaticMarkup(
      <ReasonDialog title="Т" reason={reason} confirmLabel="Так" onConfirm={async () => {}} onClose={() => {}}>текст</ReasonDialog>,
    );

  it('вимагає причину лише там, де вона обовʼязкова', () => {
    expect(dialog()).toContain('необов');
    expect(dialog('required')).toMatch(/<textarea[^>]*required/);
    expect(dialog('none')).not.toContain('<textarea');
  });
});

describe('кнопка скарги', () => {
  const button = () => renderToStaticMarkup(<ReportButton targetType="GAME" targetId="g" ownerId="m" />);

  it('є в чужої гри, немає у гостя та у власника', () => {
    expect(button()).toContain('Поскаржитися');
    as(null);
    expect(button()).toBe('');
    as({ id: 'm' });
    expect(button()).toBe('');
  });
});

it('автор не бачить типу матеріалу й позначки «виділений»', () => {
  const full = renderToStaticMarkup(<ContentForm />);
  const author = renderToStaticMarkup(<ContentForm basePath="/my/articles" articleOnly />);
  expect(full).toContain('Виділений матеріал');
  expect(author).not.toContain('Виділений матеріал');
  expect(author).not.toContain('Довідка');
});

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ApplicationHistory from '@/components/games/ApplicationHistory';
import type { ApplicationEvent } from '@/lib/api';

const event = (id: string, type: ApplicationEvent['type'], extra: Partial<ApplicationEvent> = {}): ApplicationEvent => ({
  id, type, actorRole: 'MASTER', note: null, createdAt: '2026-12-01T17:00:00.000Z', ...extra,
});

describe('історія заявки', () => {
  it('показує події по черзі, причину як текст і рішення адміністратора', () => {
    const html = renderToStaticMarkup(
      <ApplicationHistory
        events={[
          event('1', 'APPLICATION_SUBMITTED', { actorRole: 'PLAYER', note: '<b>Привіт</b>' }),
          event('2', 'APPLICATION_REJECTED', { actorRole: 'ADMIN' }),
        ]}
      />,
    );
    expect(html.indexOf('Заявку подано')).toBeLessThan(html.indexOf('Заявку відхилено'));
    expect(html).toContain('(адміністратор)');
    expect(html).toContain('&lt;b&gt;Привіт&lt;/b&gt;');
  });

  it('не займає місця, поки рішення немає', () => {
    expect(renderToStaticMarkup(<ApplicationHistory events={[event('1', 'APPLICATION_SUBMITTED')]} />)).toBe('');
  });
});

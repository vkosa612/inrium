import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import MarkdownContent from '@/components/MarkdownContent';
import type { NotificationItem } from '@/lib/api';
import { keepLineBreaks, markdownToText } from '@/lib/markdown-text';
import { notificationText } from '@/lib/notifications';

describe('опис спільноти', () => {
  it('у картках без розмітки, а звичайний текст не змінюється', () => {
    expect(markdownToText('## Клуб\n\n- **Щосуботи** о 18:00\n- [сайт](https://e.test) та *кава*')).toBe('Клуб Щосуботи о 18:00 сайт та кава');
    expect(markdownToText('Граємо 2 * 3 рази, пишіть на my_club_name')).toBe('Граємо 2 * 3 рази, пишіть на my_club_name');
  });

  it('старі тексти зберігають переноси рядків, списки лишаються списками', () => {
    const html = (text: string) => renderToStaticMarkup(<MarkdownContent content={keepLineBreaks(text)} />);
    expect(html('Перший\nДругий')).toMatch(/Перший<br\/>\s*Другий/);
    expect(html('Правила:\n\n- раз\n- два').match(/<li/g)).toHaveLength(2);
  });
});

it.each([
  ['JOIN_REQUESTED', 'Нова заявка до спільноти «Клуб»: Олена'],
  ['JOIN_APPROVED', 'Вас прийнято до спільноти «Клуб»'],
  ['COMMUNITY_RETURNED', 'Спільноту «Клуб» повернуто на доопрацювання'],
  ['COMMUNITY_UNTAGGED', 'З матеріалу «Стаття» знято тег спільноти «Клуб»'],
] as const)('сповіщення %s', (type, text) => {
  expect(notificationText({ type, communityName: 'Клуб', itemTitle: 'Стаття', playerName: 'Олена' } as NotificationItem)).toBe(text);
});

import { expect, test, type Page } from '@playwright/test';
import { ADMIN, expectNoHorizontalOverflow, login, registerAndLogin, userMenu } from './support';

/**
 * Керування платформою: права, перевірка першої гри, скарга, блокування, журнал. Змінює дані, тому лише на тимчасовому стеку:
 *   E2E_ADMIN_EMAIL=... E2E_ADMIN_PASSWORD=... pnpm --filter @inrium/frontend e2e platform-admin
 */
test.skip(!ADMIN.email || !ADMIN.password, 'E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD не задані');
test.setTimeout(90_000);

const SHOTS = process.env.E2E_SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const menuLink = (page: Page, name: string | RegExp) => page.locator('#user-menu').getByRole('link', { name });

test('від першої гри майстра до блокування', async ({ browser }) => {
  const stamp = Date.now().toString(36);
  const title = `Перша гра ${stamp}`;
  const password = `E2e-${stamp}-Passw0rd!`;
  const email = (role: string) => `e2e-${['Майстер', 'Модератор', 'Гравець'].indexOf(role)}-${stamp}@e2e.invalid`;
  const errors: string[] = [];
  const person = async (name: string) => {
    const page = await (await browser.newContext()).newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    return page;
  };
  const [admin, master, moderator, player] = await Promise.all(['admin', 'master', 'mod', 'player'].map(person));
  for (const [page, role] of [[master, 'Майстер'], [moderator, 'Модератор'], [player, 'Гравець']] as const) {
    await registerAndLogin(page, `${role} ${stamp}`, email(role), password);
  }

  // ── Адмін роздає роль і права ──
  await login(admin, ADMIN.email, ADMIN.password, '/admin/users');
  const row = (name: string) => admin.locator('li', { hasText: `${name} ${stamp}` });
  await admin.getByRole('searchbox').fill(stamp);
  await admin.getByRole('button', { name: 'Знайти' }).click();
  await expect(admin.locator('main li')).toHaveCount(3);
  await row('Майстер').getByRole('combobox').selectOption('GAME_MASTER');
  await expect(row('Майстер').getByRole('combobox')).toHaveValue('GAME_MASTER');
  await expect(row('Модератор').getByRole('checkbox', { name: 'Модератор' })).toBeEnabled();
  await row('Модератор').getByRole('checkbox', { name: 'Модератор' }).click();
  await expect(row('Модератор').getByRole('checkbox', { name: 'Модератор' })).toBeChecked();
  await expect(row('Модератор').getByRole('checkbox', { name: 'Автор блогу' })).toBeEnabled();
  await row('Модератор').getByRole('checkbox', { name: 'Автор блогу' }).click();
  await expect(row('Модератор').getByRole('checkbox', { name: 'Автор блогу' })).toBeChecked();
  // Роль адміністратора — лише після підтвердження.
  await row('Гравець').getByRole('combobox').selectOption('ADMIN');
  await admin.getByRole('dialog').getByRole('button', { name: 'Назад' }).click();
  await expect(row('Гравець').getByRole('combobox')).toHaveValue('PLAYER');
  await shot(admin, 'users');

  // ── Перша гра чекає на перевірку ──
  await master.goto('/my/games/new');
  await expect(master.getByText('кожну нову гру перевіряє модератор')).toBeVisible();
  await master.locator('input[required]').first().fill(title);
  await master.locator('textarea').first().fill('Коротка історія для новачків.');
  await master.locator('select').filter({ hasText: 'Чернетка' }).selectOption('OPEN');
  await master.getByLabel('Дата і час (за Києвом)').fill('2030-01-15T19:00');
  await master.locator('button[type=submit]').click();
  await master.waitForURL(/\/edit$/);
  const editUrl = master.url();
  await master.goto('/my/games');
  await expect(master.getByText('На перевірці')).toBeVisible();
  await player.goto('/games');
  await expect(player.getByText(title)).toHaveCount(0);

  // ── Модератор повертає, майстер виправляє, модератор схвалює ──
  await moderator.goto('/');
  await userMenu(moderator).click();
  await menuLink(moderator, /^Модерація \(\d+\)$/).click();
  const queued = moderator.locator('article', { hasText: title });
  await expect(queued).toBeVisible();
  await shot(moderator, 'queue');
  await queued.getByRole('button', { name: 'Повернути на доопрацювання' }).click();
  await moderator.getByRole('dialog').getByRole('textbox').fill('Додайте вік учасників');
  await shot(moderator, 'return-dialog');
  await moderator.getByRole('dialog').getByRole('button', { name: 'Повернути' }).click();
  await expect(queued).toHaveCount(0);

  await master.goto('/my/games');
  await expect(master.getByText('Причина: Додайте вік учасників')).toBeVisible();
  await shot(master, 'my-games-returned');
  await master.goto(editUrl);
  await master.locator('textarea').first().fill('Коротка історія для новачків, 16+.');
  await master.locator('select').filter({ hasText: 'Чернетка' }).selectOption('OPEN');
  await master.locator('button[type=submit]').click();
  await master.waitForURL(/\/my\/games$/);
  await moderator.reload();
  await queued.getByRole('button', { name: 'Схвалити й опублікувати' }).click();
  await expect(queued).toHaveCount(0);
  await master.goto('/my/notifications');
  await expect(master.getByText(`Гру «${title}» перевірено, вона вже на сайті`)).toBeVisible();

  // ── Гравець записується і скаржиться ──
  await player.goto('/games');
  await player.locator('a[href^="/games/"]', { hasText: title }).click();
  await player.getByRole('button', { name: 'Подати заявку' }).click();
  await expect(player.getByText('Ваша заявка')).toBeVisible();
  await player.getByRole('button', { name: 'Поскаржитися' }).click();
  await player.getByRole('dialog').getByRole('combobox').selectOption('OTHER');
  await player.getByRole('dialog').getByRole('textbox').fill('Майстер просить гроші наперед');
  await shot(player, 'report-dialog');
  await player.getByRole('dialog').getByRole('button', { name: 'Надіслати скаргу' }).click();
  await expect(player.getByText('скаргу надіслано')).toBeVisible();

  await moderator.goto('/moderation');
  await moderator.getByRole('button', { name: /^Скарги/ }).click();
  await expect(moderator.getByText('Майстер просить гроші наперед')).toBeVisible();
  await shot(moderator, 'reports');
  await moderator.setViewportSize({ width: 320, height: 700 });
  await expectNoHorizontalOverflow(moderator);
  await moderator.setViewportSize({ width: 1280, height: 800 });
  await moderator.getByRole('button', { name: 'Відхилити скаргу' }).click();
  await expect(moderator.getByText('Нових скарг немає.')).toBeVisible();
  // Модератор не адмін.
  await moderator.goto('/admin/users');
  await expect(moderator.getByRole('heading', { name: 'Доступ заборонено' })).toBeVisible();

  // ── Модератор ще й автор: пише статтю ──
  await moderator.goto('/my/articles/new');
  await moderator.locator('input[required]').first().fill(`Стаття ${stamp}`);
  await moderator.locator('select').filter({ hasText: 'Чернетка' }).selectOption('PUBLISHED');
  await moderator.locator('textarea').last().fill('Текст статті.');
  await moderator.getByRole('button', { name: 'Створити' }).click();
  await moderator.waitForURL(/\/my\/articles\/[^/]+\/edit$/);
  await moderator.goto('/my/articles');
  await moderator.getByRole('link', { name: `Стаття ${stamp}` }).click();
  await expect(moderator.getByRole('heading', { level: 1 })).toHaveText(`Стаття ${stamp}`);

  // ── Блокування: наслідки видно заздалегідь ──
  await row('Майстер').getByRole('button', { name: 'Заблокувати' }).click();
  const dialog = admin.getByRole('dialog');
  await expect(dialog.getByText('Буде скасовано ігор: 1')).toBeVisible();
  await dialog.getByRole('textbox').fill('Просить гроші наперед');
  await shot(admin, 'block-dialog');
  await dialog.getByRole('button', { name: 'Заблокувати' }).click();
  await expect(row('Майстер').getByText('Причина: Просить гроші наперед')).toBeVisible();
  await player.goto('/my/notifications');
  await expect(player.getByText(`Гру «${title}» скасовано`)).toBeVisible();
  await master.context().clearCookies();
  await login(master, email('Майстер'), password);
  await expect(master.getByText(/Акаунт заблоковано\. Причина: Просить гроші наперед/)).toBeVisible();

  // ── Усе записано в журнал ──
  await admin.goto('/admin/actions');
  await admin.getByRole('searchbox').fill(stamp);
  await admin.getByRole('button', { name: 'Знайти' }).click();
  await expect(admin.getByRole('listitem').filter({ hasText: 'Заблоковано' })).toContainText('Просить гроші наперед');
  await expect(admin.getByText('Гравець → Майстер')).toBeVisible();
  await shot(admin, 'actions');
  await admin.goto('/admin/games');
  await expect(admin.locator('article', { hasText: title })).toContainText('Скасован');
  await shot(admin, 'games');
  await admin.setViewportSize({ width: 320, height: 700 });
  for (const path of ['/admin/users', '/admin/actions', '/admin/games']) {
    await admin.goto(path);
    await expect(admin.locator('main h1')).toBeVisible();
    await expectNoHorizontalOverflow(admin);
  }
  expect(errors).toEqual([]);
});

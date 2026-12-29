import { expect, test, type Page } from '@playwright/test';
import { expectNoHorizontalOverflow, login, userMenu } from './support';

/**
 * Повний шлях: заявка → майстер бачить → схвалення → гравець бачить → скасування. Потрібен GM-акаунт (seed):
 *   E2E_MASTER_EMAIL=... E2E_MASTER_PASSWORD=... pnpm --filter @inrium/frontend e2e notifications
 * Без цих змінних тест пропускається (статус NOT RUN, а не PASS).
 */
const GM_EMAIL = process.env.E2E_MASTER_EMAIL ?? '';
const GM_PASSWORD = process.env.E2E_MASTER_PASSWORD ?? '';
test.skip(!GM_EMAIL || !GM_PASSWORD, 'E2E_MASTER_EMAIL / E2E_MASTER_PASSWORD не задані');

const bell = (page: Page) => page.locator('header').getByRole('link', { name: /^Сповіщення/ });

test('майстер і гравець дізнаються про дії одне одного', async ({ browser }) => {
  const stamp = Date.now().toString(36);
  const title = `Гра ${stamp}`;
  const email = `e2e-ntf-${stamp}@e2e.invalid`;
  const password = `E2e-${stamp}-Passw0rd!`;
  const gm = await (await browser.newContext()).newPage();
  const player = await (await browser.newContext()).newPage();

  await login(gm, GM_EMAIL, GM_PASSWORD, '/my/games/new');
  await gm.waitForURL(/\/my\/games\/new/);
  await gm.getByRole('textbox').first().fill(title);
  await gm.locator('textarea').first().fill('Опис гри для перевірки сповіщень.');
  await gm.locator('select').filter({ hasText: 'Чернетка' }).selectOption('OPEN');
  await gm.locator('button[type=submit]').click();
  await gm.waitForURL(/\/my\/games\/[^/]+\/edit/);

  await player.goto('/register');
  await player.locator('input[type=text]').first().fill(`Гравець ${stamp}`);
  await player.locator('input[type=email]').fill(email);
  await player.locator('input[type=password]').first().fill(password);
  await player.locator('button[type=submit]').click();
  await expect(player.getByTestId('register-done')).toBeVisible();
  await login(player, email, password);
  await player.waitForURL((url) => url.pathname !== '/login');
  await expect(userMenu(player)).toBeVisible();
  await expect(bell(player)).toHaveAccessibleName('Сповіщення');

  await player.goto('/games');
  await player.locator('a[href^="/games/"]', { hasText: title }).click();
  await player.getByRole('button', { name: 'Подати заявку' }).click();
  await expect(player.getByText('Ваша заявка')).toBeVisible();

  await gm.goto('/');
  await expect(bell(gm)).toHaveAccessibleName(/непрочитаних: \d+/);
  await bell(gm).click();
  await gm.getByRole('link', { name: `Нова заявка на гру «${title}»` }).click();
  await gm.waitForURL(/\/applications$/);
  await gm.getByRole('button', { name: 'Схвалити' }).click();
  await expect(gm.getByText('Схвалено').first()).toBeVisible();

  await player.goto('/my/notifications');
  await expect(player.getByText(`Вашу заявку на гру «${title}» схвалено`)).toBeVisible();
  await expect(bell(player)).toHaveAccessibleName('Сповіщення');
  await player.setViewportSize({ width: 320, height: 700 });
  await expectNoHorizontalOverflow(player);

  // Посилання з листа веде просто до перемикача; вибір зберігається.
  await player.goto('/profile#game-emails');
  const emails = player.getByRole('checkbox', { name: /Листи про ігри/ });
  await expect(emails).toBeInViewport();
  await expect(emails).toBeChecked();
  await emails.click();
  await expect(player.getByText('Листи вимкнено')).toBeVisible();
  await player.reload();
  await expect(emails).not.toBeChecked();
  await player.goto('/my/notifications');

  await gm.goto('/my/games');
  await gm.getByRole('button', { name: 'Скасувати гру' }).first().click();
  const dialog = gm.getByRole('dialog', { name: new RegExp(title) });
  await dialog.getByRole('textbox').fill('Майстер захворів');
  await dialog.getByRole('button', { name: 'Скасувати гру' }).click();
  await expect(dialog).toHaveCount(0);
  await player.reload();
  await expect(player.getByText('Причина: Майстер захворів')).toBeVisible();
  await player.getByRole('link', { name: `Гру «${title}» скасовано` }).click();
  await expect(player.getByRole('heading', { name: 'Мої заявки' })).toBeVisible();
});

import { expect, test } from '@playwright/test';
import { ADMIN, approveGame, login } from './support';

/** Створює гру від імені майстра, тому лише на тимчасовому стеку. */
const EMAIL = process.env.E2E_MASTER_EMAIL ?? '';
const PASSWORD = process.env.E2E_MASTER_PASSWORD ?? '';
const KYIV_TIME = '15 січня 2027 р. о 19:00 за Києвом';

test.skip(!EMAIL || !PASSWORD || !ADMIN.email, 'E2E_MASTER_* / E2E_ADMIN_* не задані');
test.use({ timezoneId: 'Europe/Warsaw' });

test('19:00 у формі — це 19:00 за Києвом на всіх сторінках', async ({ page, browser }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const title = `Час гри ${Date.now()}`;

  await login(page, EMAIL, PASSWORD, '/my/games/new');
  const startsAt = page.getByLabel('Дата і час (за Києвом)');
  await startsAt.fill('2027-01-15T19:00');
  await expect(page.getByText('У вас: 18:00')).toBeVisible();
  await page.locator('input[required]').first().fill(title);
  await page.locator('textarea').first().fill('Перевірка часу початку гри.');
  await page.locator('select').first().selectOption('OPEN');
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/my\/games\/[^/]+\/edit$/);
  await expect(startsAt).toHaveValue('2027-01-15T19:00');

  await approveGame(browser, title);

  await page.goto('/my/games');
  await expect(page.getByText(KYIV_TIME).first()).toBeVisible();
  await expect(page.getByText('У вас: 18:00').first()).toBeVisible();

  await page.goto('/');
  await expect(page.locator('.home-card--game', { hasText: title })).toContainText(KYIV_TIME);

  await page.goto('/games');
  const card = page.locator('a[href^="/games/"]', { hasText: title });
  await expect(card).toContainText(KYIV_TIME);
  await card.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(page.getByText(KYIV_TIME)).toBeVisible();
  await expect(page.getByText('У вас: 18:00')).toBeVisible();

  // Та сама готова сторінка з кешу для людини в Києві — без підказки.
  const kyiv = await browser.newContext({ timezoneId: 'Europe/Kiev' });
  const kyivPage = await kyiv.newPage();
  await kyivPage.goto(page.url());
  await expect(kyivPage.getByText(KYIV_TIME)).toBeVisible();
  await expect(kyivPage.getByRole('button', { name: /Тема/ }).first()).toBeVisible();
  await expect(kyivPage.getByText('У вас:')).toHaveCount(0);
  await kyiv.close();

  await page.goto('/my/games');
  await page.locator('div', { hasText: title }).locator('a[href$="/edit"]').first().click();
  await expect(startsAt).toHaveValue('2027-01-15T19:00');
  await startsAt.fill('');
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/my\/games$/);
  await page.goto('/games');
  await expect(card).toContainText('Дата уточнюється');
  expect(errors).toEqual([]);
});

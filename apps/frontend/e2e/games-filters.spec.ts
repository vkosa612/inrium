import { expect, test, type Page } from '@playwright/test';
import { expectNoHorizontalOverflow, login, logout } from './support';

const GM_EMAIL = process.env.E2E_GM_EMAIL ?? 'gm@inrium.local';
const GM_PASSWORD = process.env.E2E_GM_PASSWORD ?? 'Gm12345!';

async function fillGameForm(page: Page, title: string, options: { paid?: boolean; beginner?: boolean } = {}) {
  await page.goto('/my/games/new');
  await page.getByLabel('Назва *').fill(title);
  await page.locator('textarea').first().fill('Опис тестової гри для перевірки фільтрів і заявок гравця.');
  const system = page.getByLabel('Ігрова система');
  const values = await system.locator('option').evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLOptionElement).value).filter(Boolean),
  );
  if (values[0]) await system.selectOption(values[0]);
  await page.getByLabel('Макс. гравців').fill('2');
  if (options.beginner) await page.getByLabel('Підходить для новачків').check();
  if (options.paid) {
    await page.getByLabel('Платна').check();
    await page.getByLabel('Вартість *').fill('150');
  }
  await page.getByLabel('Статус').selectOption('OPEN');
  await page.getByRole('button', { name: 'Створити гру' }).click();
  await page.waitForURL(/\/my\/games\/.+\/edit/);
}

test.describe('створення гри, фільтри і заявка', () => {
  test('GM створює гру, PLAYER знаходить її фільтрами і подає заявку', async ({ page }) => {
    const stamp = Date.now().toString(36);
    const title = `E2E фільтри ${stamp}`;
    const playerEmail = `e2e-player-${stamp}@e2e.invalid`;
    const playerPassword = `E2e-${stamp}-Passw0rd!`;

    await login(page, GM_EMAIL, GM_PASSWORD, '/my/games/new');
    await expect(page.getByRole('heading', { name: 'Створити гру' })).toBeVisible();
    await fillGameForm(page, title, { paid: true, beginner: true });
    await logout(page);

    await page.goto('/register');
    await page.locator('input[type=text]').first().fill(`Гравець ${stamp}`);
    await page.locator('input[type=email]').fill(playerEmail);
    await page.locator('input[type=password]').first().fill(playerPassword);
    await page.getByRole('button', { name: /Зареєструватися|Створити/ }).click();
    await expect(page.getByTestId('register-done')).toBeVisible();
    await login(page, playerEmail, playerPassword);

    await page.goto('/games');
    await page.getByLabel('Вартість').selectOption('true');
    await expect(page).toHaveURL(/isPaid=true/);
    await page.getByLabel('Для новачків').selectOption('true');
    await expect(page).toHaveURL(/isPaid=true/);
    await expect(page).toHaveURL(/beginnerFriendly=true/);
    await page.getByRole('link', { name: title }).click();
    await page.waitForURL(/\/games\/e2e-/);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText('Вартість:')).toBeVisible();
    await expect(page.getByText('150 грн за сесію')).toBeVisible();
    await expect(page.getByText('Для новачків: так')).toBeVisible();
    await page.getByRole('button', { name: 'Подати заявку' }).click();
    await expect(page.getByText('Очікує рішення')).toBeVisible();
  });

  test('заповнена гра не показує кнопку заявки', async ({ page }) => {
    const stamp = Date.now().toString(36);
    const title = `E2E повна ${stamp}`;

    await login(page, GM_EMAIL, GM_PASSWORD, '/my/games/new');
    await fillGameForm(page, title);
    await page.getByLabel('Статус').selectOption('FULL');
    await page.getByRole('button', { name: 'Зберегти зміни' }).click();
    await page.waitForURL(/\/my\/games$/);
    await logout(page);

    await page.goto(`/games?search=${encodeURIComponent(title)}&occupancy=closed`);
    await expect(page.getByRole('link', { name: title })).toBeVisible();
    await expect(page.getByText('Закрита для заявок')).toBeVisible();
    await page.getByRole('link', { name: title }).click();
    await page.waitForURL(/\/games\/e2e-/);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Подати заявку' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Увійти, щоб подати заявку' })).toHaveCount(0);
  });

  test('мобільні фільтри каталогу не дають горизонтального скролу', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/games');
    await page.getByRole('button', { name: 'Фільтри ігор' }).click();
    await expect(page.getByLabel('Заповненість')).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});

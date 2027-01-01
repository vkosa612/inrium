import { expect, type Browser, type Page } from '@playwright/test';

export async function login(page: Page, email: string, password: string, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : '/login');
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.getByRole('button', { name: 'Увійти' }).click();
}

/** Кнопка меню користувача в шапці: видима лише для авторизованих (ширина від 1024px). */
export const userMenu = (page: Page) => page.getByRole('button', { name: /^Меню користувача/ });

export async function logout(page: Page) {
  await userMenu(page).click();
  await page.locator('#user-menu').getByRole('button', { name: 'Вийти' }).click();
}

export async function expectNoHorizontalOverflow(page: Page) {
  const size = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(size.scroll, 'сторінка ширша за екран').toBeLessThanOrEqual(size.client);
}

export const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? '', password: process.env.E2E_ADMIN_PASSWORD ?? '' };

/** Реєструє звичайного користувача й входить ним (стек без підтвердження пошти). */
export async function registerAndLogin(page: Page, name: string, email: string, password: string) {
  await page.goto('/register');
  await page.locator('input[type=text]').first().fill(name);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').first().fill(password);
  await page.locator('button[type=submit]').click();
  await expect(page.getByTestId('register-done')).toBeVisible();
  await login(page, email, password);
  await page.waitForURL((url) => url.pathname !== '/login');
}

/** Гру майстра, який ще не провів трьох ігор, випускає на сайт модератор. */
export async function approveGame(browser: Browser, title: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page, ADMIN.email, ADMIN.password, '/moderation');
  const card = page.locator('article', { hasText: title });
  await card.getByRole('button', { name: 'Схвалити й опублікувати' }).click();
  await expect(card).toHaveCount(0);
  await context.close();
}

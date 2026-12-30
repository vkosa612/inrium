import { expect, test, type Page } from '@playwright/test';
import { login } from './support';

/**
 * Конструктор банерів змінює слайди. На живій локальній БД запускати лише після backup і з restore.
 */
const EMAIL = process.env.E2E_EDITOR_EMAIL ?? '';
const PASSWORD = process.env.E2E_EDITOR_PASSWORD ?? '';

test.skip(!EMAIL || !PASSWORD, 'E2E_EDITOR_EMAIL / E2E_EDITOR_PASSWORD не задані');
test.describe.configure({ mode: 'serial', timeout: 90_000 });

let page: Page;

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await login(page, EMAIL, PASSWORD, '/admin/home-banner');
  await expect(page.getByRole('heading', { name: 'Конструктор банерів' })).toBeVisible();
});
test.afterAll(() => page.close());

test('чернетка не потрапляє на сайт, публікація показує текст', async () => {
  await page.goto('/admin/home-banner');
  await expect(page.getByRole('heading', { name: 'Конструктор банерів' })).toBeVisible();
  const createFirst = page.getByRole('button', { name: 'Створити банер' });
  const layers = page.getByText('Шари', { exact: true });
  await expect(createFirst.or(layers)).toBeVisible();
  await page.waitForLoadState('networkidle');
  if (!(await layers.isVisible()) && (await createFirst.isVisible())) await createFirst.click();
  await expect(layers).toBeVisible();

  await page.getByRole('button', { name: 'Заголовок' }).click();
  await page.getByLabel('Текст').fill('Слайд конструктора');
  await page.getByRole('button', { name: 'Зберегти чернетку' }).click();
  await expect(page.getByRole('status')).toContainText('Чернетку збережено');

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Слайд конструктора');

  await page.goto('/admin/home-banner');
  await page.getByRole('button', { name: 'Опублікувати' }).click();
  await expect(page.getByRole('status')).toContainText('Опубліковано');

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Слайд конструктора');
});

test('елемент можна додати, а скасування повертає чернетку', async () => {
  await page.goto('/admin/home-banner');
  await expect(page.getByText('Шари', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Фігура' }).click();
  await expect(page.getByText('Є незбережені зміни')).toBeVisible();
  await page.getByRole('button', { name: 'Скасувати' }).click();
  await expect(page.getByText('Є незбережені зміни')).toHaveCount(0);
});

test('mobile-розкладка, дубль і другий слайд не ламають чернетку', async () => {
  await page.goto('/admin/home-banner');
  await expect(page.getByText('Шари', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Mobile 390' }).click();
  await page.getByRole('button', { name: 'Скласти mobile' }).click();
  await expect(page.getByText('Є незбережені зміни')).toBeVisible();
  await page.getByRole('button', { name: 'Зберегти чернетку' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Чернетку збережено' })).toBeVisible();

  await page.getByRole('button', { name: 'Дублювати' }).click();
  await expect(page.locator('.banner-builder__panel > button').filter({ hasText: 'Слайд конструктора' })).toHaveCount(2);
  await page.getByRole('button', { name: 'Опублікувати' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Опубліковано' })).toBeVisible();

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Слайд конструктора');
});

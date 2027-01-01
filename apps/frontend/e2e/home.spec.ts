import { expect, test, type Page } from '@playwright/test';
import { expectNoHorizontalOverflow, userMenu } from './support';

const NAV = ['/games', '/systems', '/news', '/articles', '/communities', '/help'];
const WIDTHS = [320, 375, 390, 768, 1024, 1440];

/** Роль підміняється лише у відповіді /auth/me: перевіряємо шапку, а не права доступу. */
async function openHomeAs(page: Page, role: string | null) {
  await page.route('**/api/auth/me', (route) =>
    role
      ? route.fulfill({
          json: { success: true, data: { id: 'e2e', email: 'e2e@e2e.invalid', displayName: 'Дуже Довге Імʼя Користувача', role, status: 'ACTIVE', avatarUrl: null } },
        })
      : route.fulfill({ status: 401, json: { success: false, error: { code: 'AUTH_REQUIRED', message: '' } } }),
  );
  await page.route('**/api/notifications/unread-count', (route) => route.fulfill({ json: { success: true, data: { count: 120 } } }));
  await page.route('**/api/moderation/summary', (route) => route.fulfill({ json: { success: true, data: { games: 0, reports: 0 } } }));
  await page.goto('/');
}

for (const width of WIDTHS) {
  test.describe(`головна ${width}px`, () => {
    test.use({ viewport: { width, height: width < 768 ? 800 : 900 } });

    for (const role of [null, 'PLAYER', 'GAME_MASTER', 'ADMIN']) {
      test(`${role ?? 'гість'}: без горизонтального скролу, шапка відповідає ролі`, async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await openHomeAs(page, role);

        if (width < 1024) {
          await page.getByRole('button', { name: 'Відкрити меню' }).click();
        } else if (role) {
          await userMenu(page).click();
        }
        const header = page.locator('header');
        await expect(header.locator('a[href="/login"]:visible')).toHaveCount(role ? 0 : 1);
        await expect(header.locator('a[href="/profile"]:visible')).toHaveCount(role ? 1 : 0);
        await expect(header.locator('a[href="/my/games/new"]:visible')).toHaveCount(role === 'GAME_MASTER' || role === 'ADMIN' ? 1 : 0);
        await expect(header.locator('a[href="/admin"]:visible')).toHaveCount(role === 'ADMIN' ? 1 : 0);
        for (const href of [...NAV, '/search']) await expect(header.locator(`a[href="${href}"]:visible`)).toHaveCount(1);

        await expectNoHorizontalOverflow(page);
        // Шапка не вилазить за поля сторінки, навіть якщо сам екран ще не переповнено.
        const edge = await page.locator('.site-header__bar').evaluate((el) => {
          const last = [...el.querySelectorAll('a, button')].filter((x) => (x as HTMLElement).offsetParent).map((x) => x.getBoundingClientRect().right);
          return { right: Math.max(...last), limit: el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight) };
        });
        expect(edge.right).toBeLessThanOrEqual(edge.limit + 1);
        expect(errors).toEqual([]);
      });
    }

    test('зображення завантажуються, h1 один', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('h1')).toHaveCount(1);
      for (const img of await page.locator('main img:visible').all()) {
        await img.scrollIntoViewIfNeeded();
        await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
      }
    });
  });
}

test.describe('навігація', () => {
  test("комп'ютер: кожен розділ відкривається й позначається поточним", async ({ page }) => {
    for (const href of NAV) {
      await page.goto('/');
      await page.locator(`header a[href="${href}"]:visible`).click();
      await page.waitForURL(`**${href}`);
      await expect(page.locator(`header a[href="${href}"]:visible`)).toHaveAttribute('aria-current', 'page');
    }
  });

  test('клавіатура: перший Tab — логотип, фокус видимий, меню користувача закриває Escape', async ({ page }) => {
    await openHomeAs(page, 'PLAYER');
    await expect(userMenu(page)).toBeVisible();
    await page.keyboard.press('Tab');
    const logo = page.locator('header .site-logo');
    await expect(logo).toBeFocused();
    expect(await logo.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');

    await userMenu(page).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(page.locator('#user-menu a').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#user-menu')).toBeHidden();
    await expect(userMenu(page)).toBeFocused();
  });
});

for (const theme of ['dark', 'light'] as const) {
test(`контраст тексту не нижчий за 4.5:1 у темі ${theme} (без банера: там фон — зображення)`, async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem('inrium-theme', value), theme);
  await openHomeAs(page, 'ADMIN');
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(userMenu(page)).toBeVisible();
  const low = await page.evaluate(() => {
    const parse = (value: string) => {
      const [r, g, b, a = 1] = (value.match(/[\d.]+/g) ?? []).map(Number);
      return [r, g, b, a];
    };
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const background = (el: Element | null): number[] => {
      if (!el) return [13, 13, 20];
      const [r, g, b, a] = parse(getComputedStyle(el).backgroundColor);
      if (a === 1) return [r, g, b];
      const under = background(el.parentElement);
      return [r, g, b].map((v, i) => v * a + under[i] * (1 - a));
    };
    const result: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('header *, main *, footer *')) {
      const text = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent?.trim()).join('');
      if (!text || !el.offsetParent || el.closest('.home-banner, .home-banner-slider, .banner-canvas, .home-hero-editorial')) continue;
      const [a, b] = [luminance(parse(getComputedStyle(el).color).slice(0, 3)), luminance(background(el))].sort((x, y) => y - x);
      const ratio = (a + 0.05) / (b + 0.05);
      if (ratio < 4.5) result.push(`${ratio.toFixed(2)} «${text.slice(0, 40)}»`);
    }
    return result;
  });
  expect(low).toEqual([]);
});
}

test.describe('портальна сітка', () => {
  test('бічної колонки немає, контент на всю ширину', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.locator('.home-portal__aside')).toHaveCount(0);
    await expect(page.locator('.home-hero-editorial')).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('мобільне меню', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('дотиком відкриває розділи й закривається після переходу', async ({ page }) => {
    for (const href of [...NAV, '/login', '/register']) {
      await page.goto('/');
      await page.getByRole('button', { name: 'Відкрити меню' }).tap();
      await page.locator(`#mobile-menu a[href="${href}"]`).tap();
      await page.waitForURL(`**${href}`);
      await expect(page.locator('#mobile-menu')).toBeHidden();
    }
  });

  test('Escape повертає фокус, Tab не виходить із меню, сторінка не прокручується', async ({ page }) => {
    await page.goto('/');
    const burger = page.locator('.site-header__burger');
    await burger.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#mobile-menu')).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe('hidden');
    for (let i = 0; i < 20; i += 1) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => Boolean(document.activeElement?.closest('header')))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-menu')).toBeHidden();
    await expect(burger).toBeFocused();
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden');
  });

  test('зони натискання не менші за 44px', async ({ page }) => {
    await openHomeAs(page, 'ADMIN');
    await page.getByRole('button', { name: 'Відкрити меню' }).tap();
    const targets = page.locator('header a:visible:not(.site-logo), header button:visible, footer .site-footer__link');
    for (const target of await targets.all()) {
      const box = await target.boundingBox();
      expect(box?.height, await target.innerText()).toBeGreaterThanOrEqual(44);
    }
  });
});

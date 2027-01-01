import { expect, test, type Page } from '@playwright/test';
import { ADMIN, approveGame, expectNoHorizontalOverflow, login, registerAndLogin } from './support';

/**
 * Живі спільноти: заявка на нову, схвалення, вступ, теги, керування. Змінює дані, тому лише на тимчасовому стеку:
 *   E2E_ADMIN_EMAIL=... E2E_ADMIN_PASSWORD=... pnpm --filter @inrium/frontend e2e communities
 */
test.skip(!ADMIN.email || !ADMIN.password, 'E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD не задані');
test.setTimeout(120_000);

const SHOTS = process.env.E2E_SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};

test('від заявки на спільноту до тегів на її сторінці', async ({ browser }) => {
  const stamp = Date.now().toString(36);
  const club = `Клуб Лева ${stamp}`;
  const errors: string[] = [];
  const person = async (name: string) => {
    const page = await (await browser.newContext()).newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    return page;
  };
  const [admin, founder, master] = await Promise.all(['admin', 'founder', 'master'].map(person));
  await registerAndLogin(founder, `Засновник ${stamp}`, `e2e-f-${stamp}@e2e.invalid`, `E2e-${stamp}-Passw0rd!`);
  await registerAndLogin(master, `Майстер ${stamp}`, `e2e-m-${stamp}@e2e.invalid`, `E2e-${stamp}-Passw0rd!`);
  await login(admin, ADMIN.email, ADMIN.password, '/admin/users');
  const row = admin.locator('li', { hasText: `Майстер ${stamp}` });
  await admin.getByRole('searchbox').fill(stamp);
  await admin.getByRole('button', { name: 'Знайти' }).click();
  await row.getByRole('combobox').selectOption('GAME_MASTER');
  await expect(row.getByRole('combobox')).toHaveValue('GAME_MASTER');
  await expect(row.getByRole('checkbox', { name: 'Автор блогу' })).toBeEnabled();
  await row.getByRole('checkbox', { name: 'Автор блогу' }).click();
  await expect(row.getByRole('checkbox', { name: 'Автор блогу' })).toBeChecked();

  // ── Нова спільнота: повернення, виправлення, схвалення ──
  await founder.goto('/communities');
  await founder.getByRole('link', { name: 'Створити спільноту' }).click();
  await founder.getByLabel('Назва *').fill(club);
  await founder.locator('textarea').fill('Граємо у Львові.');
  await shot(founder, '1-proposal-form');
  await founder.getByRole('button', { name: 'Надіслати на перевірку' }).click();
  await founder.waitForURL(/\/my\/communities\/proposals\//);
  await expect(founder.getByText('Заявку надіслано на перевірку')).toBeVisible();

  await admin.goto('/admin/communities');
  const waiting = admin.locator('article', { hasText: club });
  await shot(admin, '2-admin-queue');
  await waiting.getByRole('button', { name: 'Повернути на доопрацювання' }).click();
  await admin.getByRole('dialog').getByRole('textbox').fill('Додайте, коли ви граєте');
  await admin.getByRole('dialog').getByRole('button', { name: 'Повернути' }).click();
  await expect(waiting).toHaveCount(0);

  await founder.goto('/my/notifications');
  await founder.getByText(`Спільноту «${club}» повернуто на доопрацювання`).click();
  await expect(founder.getByText('Адміністратор просить виправити: Додайте, коли ви граєте')).toBeVisible();
  await founder.locator('textarea').fill('Настільний клуб у Львові.\n\n## Коли\n\n- **Щосуботи** о 18:00\n- Новачкам раді');
  await founder.getByRole('button', { name: 'Надіслати знову' }).click();
  await expect(founder.getByText('Заявку надіслано на перевірку')).toBeVisible();
  await admin.reload();
  await waiting.getByRole('button', { name: 'Схвалити й опублікувати' }).click();
  await expect(waiting).toHaveCount(0);
  await expect(admin.locator('li', { hasText: club })).toContainText('Учасників: 1');

  // ── Вступ ──
  await master.goto('/communities');
  const card = master.locator('a[href^="/communities/"]', { hasText: club });
  await expect(card).toContainText('Настільний клуб у Львові. Коли Щосуботи о 18:00');
  await card.click();
  await expect(master.getByRole('heading', { name: 'Коли' })).toBeVisible();
  const clubUrl = master.url();
  await master.getByLabel('Повідомлення адміну спільноти').fill('Воджу D&D третій рік');
  await shot(master, '3-community-join');
  await master.getByRole('button', { name: 'Приєднатися' }).click();
  await expect(master.getByText('Вашу заявку надіслано')).toBeVisible();

  await founder.goto('/my/communities');
  await founder.getByRole('link', { name: 'Керувати (нових заявок: 1)' }).click();
  await expect(founder.getByText('Воджу D&D третій рік')).toBeVisible();
  await shot(founder, '4-manage-requests');
  await founder.getByRole('button', { name: 'Прийняти' }).click();
  await expect(founder.getByText('Нових заявок немає.')).toBeVisible();
  await expect(founder.getByText('Учасників: 2')).toBeVisible();

  // ── Теги ──
  const game = `Прокляття Страда ${stamp}`;
  await master.goto('/my/games/new');
  await master.locator('input[required]').first().fill(game);
  await master.locator('textarea').first().fill('Готична пригода для чотирьох гравців.');
  await master.locator('select').filter({ hasText: 'Чернетка' }).selectOption('OPEN');
  await master.getByLabel('Дата і час (за Києвом)').fill('2030-01-15T19:00');
  await master.getByLabel('Спільнота').selectOption({ label: club });
  await shot(master, '5-game-form');
  await master.locator('button[type=submit]').click();
  await master.waitForURL(/\/edit$/);
  await expect(master.getByLabel('Спільнота')).not.toHaveValue('');
  await approveGame(browser, game);

  const article = `Як ми граємо ${stamp}`;
  await master.goto('/my/articles/new');
  await master.locator('input[required]').first().fill(article);
  await master.locator('select').filter({ hasText: 'Чернетка' }).selectOption('PUBLISHED');
  await master.getByLabel('Спільнота').selectOption({ label: club });
  await master.locator('textarea').last().fill('Текст статті.');
  await master.getByRole('button', { name: 'Створити' }).click();
  await master.waitForURL(/\/my\/articles\/[^/]+\/edit$/);

  const guest = await person('guest');
  await guest.goto(clubUrl);
  await expect(guest.getByRole('heading', { name: 'Найближчі ігри (1)' })).toBeVisible();
  await expect(guest.getByRole('heading', { name: 'Статті (1)' })).toBeVisible();
  await expect(guest.getByText('Учасників: 2')).toBeVisible();
  await expect(guest.getByRole('link', { name: 'Увійти, щоб приєднатися' })).toBeVisible();
  await shot(guest, '6-community-page');
  await guest.getByRole('link', { name: game }).click();
  await shot(guest, '7-game-tag');
  await guest.getByRole('link', { name: club }).click();
  await guest.getByRole('link', { name: article }).click();
  await expect(guest.getByRole('link', { name: `Спільнота: ${club}` })).toBeVisible();

  // ── Керування сторінкою ──
  await founder.getByRole('button', { name: 'Ігри та статті' }).click();
  await shot(founder, '8-manage-items');
  await founder.locator('li', { hasText: article }).getByRole('button', { name: 'Зняти тег' }).click();
  await founder.getByRole('dialog').getByRole('button', { name: 'Зняти тег' }).click();
  await expect(founder.getByText(article)).toHaveCount(0);
  await founder.getByRole('button', { name: 'Сторінка', exact: true }).click();
  await founder.locator('textarea').fill('Оновлений опис клубу.');
  await founder.getByRole('button', { name: 'Зберегти' }).click();
  await expect(founder.getByText('Збережено')).toBeVisible();
  await guest.goto(clubUrl);
  await expect(guest.getByText('Оновлений опис клубу.')).toBeVisible();
  await expect(guest.getByText('Статей поки немає.')).toBeVisible();

  // ── Адмін сайту призначає ще одного адміна спільноти ──
  await admin.reload();
  await admin.locator('li', { hasText: club }).getByRole('link', { name: 'Люди та матеріали' }).click();
  await admin.getByRole('button', { name: 'Учасники' }).click();
  await admin.getByRole('button', { name: 'Призначити адміна' }).click();
  await admin.getByRole('dialog').getByRole('searchbox').fill(`Майстер ${stamp}`);
  await admin.getByRole('dialog').getByRole('button', { name: 'Знайти' }).click();
  await admin.getByRole('dialog').getByRole('radio').check();
  await shot(admin, '9-appoint-admin');
  await admin.getByRole('dialog').getByRole('button', { name: 'Призначити' }).click();
  await expect(admin.getByText('Адмін спільноти')).toHaveCount(2);
  await master.goto('/my/notifications');
  await expect(master.getByText(`Ви тепер адмін спільноти «${club}»`)).toBeVisible();
  await expect(master.getByText(`З матеріалу «${article}» знято тег спільноти «${club}»`)).toBeVisible();

  // ── Вихід і вузький екран ──
  await master.goto(clubUrl);
  await master.getByRole('button', { name: 'Вийти', exact: true }).last().click();
  await master.getByRole('dialog').getByRole('button', { name: 'Вийти' }).click();
  await expect(master.getByRole('button', { name: 'Приєднатися' })).toBeVisible();
  await expect(master.getByText('Учасників: 1')).toBeVisible();
  for (const [page, path] of [
    [founder, clubUrl], [founder, '/communities'], [founder, '/my/communities'], [founder, '/my/communities/new'],
    [founder, founder.url()], [admin, '/admin/communities'], [admin, admin.url()],
  ] as const) {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(path);
    await expect(page.locator('main h1')).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
  await shot(admin, '10-mobile-manage');
  expect(errors).toEqual([]);
});

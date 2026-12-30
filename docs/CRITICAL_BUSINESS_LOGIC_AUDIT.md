# INRIUM — критична стабілізація бізнес-логіки та цілісності даних

Дата: 2026-12-29
Гілка: `homepage-portal-redesign`
HEAD на момент аудиту: `d5eba35661ce657f6f1ebf6ecdb93eba05804a75`
Робоче дерево: брудне; попередня незакомічена робота з фільтрів LFG збережена.
Commit / push / production deploy не виконувались. Локальні дані не скидалися.

## 1. Підтверджені дефекти

Усі заявлені класи дефектів підтверджено кодом, локальною БД і відтворюваними перевірками.

| Дефект | Статус аудиту | Доказ |
| --- | --- | --- |
| SSR/rate limit дає хибні 404 | Підтверджено | До виправлення 130 переглядів `/games/test`: 100× HTTP 200 і 30× HTTP 404. `games/[slug]/page.tsx` викликав `notFound()` на будь-яку помилку API. |
| Rate limit не розрізняє відвідувачів SSR | Підтверджено | Next.js ходить на backend зі спільної адреси контейнера. У локальному `.env` не було `TRUSTED_PROXY_HOPS`, тож діяло значення `0`. |
| Збільшення місткості лишає FULL | Підтверджено | `games.service.update()` писав `maxPlayers` і `status` незалежно. |
| Зменшення місткості дає 2/1 | Підтверджено | Не було перевірки `maxPlayers >= approvedCount`. |
| Заявка на гру з минулою датою | Підтверджено | `apply()` перевіряв лише `status === OPEN`. |
| Approve у CANCELLED | Підтверджено | `updateApplication(..., approve)` не перевіряв статус гри. |
| Довільні переходи статусів | Підтверджено | Update приймав будь-який `GameStatus`. UI показував повний список. |
| Каскадне видалення ігор майстра | Підтверджено | `Game.masterId` і `GameApplication.userId` мали `ON DELETE CASCADE`. Self-delete робив hard delete користувача. |
| Hard delete гри знищує історію заявок | Підтверджено | `games.service.remove()` завжди видаляв рядок гри; `GameApplication.gameId` каскадний. |
| Останній ADMIN може зняти свої права | Підтверджено | `adminUpdateRole` не перевіряв останнього адміністратора. Self-delete перевіряв, але не в транзакції з `FOR UPDATE`. |
| Роз’їзд часових поясів | Підтверджено | Головна форматувала `Europe/Kyiv`, сторінка гри й каталог — зону процесу/браузера. |
| Старі ігри витісняють майбутні | Підтверджено | `orderBy: startsAt asc` без пріоритету майбутніх; `limit` застосовувався до цього порядку. |

## 2. Причини

1. **Хибні 404.** Глобальний throttler 100/хв рахував усі SSR-запити як один IP. Після 429 frontend трактував будь-яку помилку як відсутній ресурс. Каталог і головна ковтали помилки в порожній список.
2. **Місткість.** Не було атомарної синхронізації OPEN/FULL після зміни `maxPlayers`. Approve уже мав `SELECT … FOR UPDATE`, але update місткості — ні.
3. **Статуси.** Не було централізованої матриці переходів і перевірки дати старту.
4. **Втрата даних.** Prisma `onDelete: Cascade` плюс hard delete користувача/гри.
5. **Останній адмін.** Перевірка лише на self-delete і без блокування рядків адміністраторів.
6. **Час.** `timestamp without time zone` зберігає UTC-момент, але UI форматував його різними політиками. Окремого IANA-поля події не було.
7. **Сортування.** Фільтр доступу був, але порядок не відділяв майбутні ігри від минулих і завершених до `LIMIT`.

## 3. Реалізовані виправлення

### Rate limit, SSR, HTTP-помилки
- Додано `AppThrottlerGuard`: ключ — `req.ip` після довірених proxy hops.
- Внутрішній SSR приймається лише з `INTERNAL_SSR_SECRET` (≥16) і timing-safe порівнянням. Підроблений `X-Forwarded-For` / `X-Inrium-*` від браузера не змінює ключ.
- Next.js middleware зрізає клієнтські внутрішні заголовки й виставляє `x-inrium-verified-ip`.
- Публічне читання (GET/HEAD, крім `/api/auth`) має окремий ліміт `THROTTLE_PUBLIC_READ_LIMIT=300`. Мутації лишаються на `THROTTLE_LIMIT=100`. Login/register/reset не послаблено.
- Локальний Docker: `TRUSTED_PROXY_HOPS=1` (backend бачить Next.js як проксі).
- 404 лише коли ресурс справді відсутній; 429/503/500 показують error state і retry. Каталог більше не маскує збій порожнім списком.

### Місткість і набір
- Не можна зменшити `maxPlayers` нижче кількості APPROVED.
- Авто-FULL відкривається після збільшення місткості, якщо склад був заповнений попереднім лімітом.
- Явне FULL майстра при неповному складі не відкривається автоматично.
- Approve лишається атомарним; apply тепер теж блокує рядок гри.

### Життєвий цикл
- Централізована матриця переходів на сервері.
- UI показує лише поточний статус і дозволені дії.
- Нові заявки заборонені після `startsAt`, без автоматичного FINISHED.
- Approve дозволений лише в OPEN/FULL.

### Видалення
- `Game.masterId` і `GameApplication.userId`: `ON DELETE RESTRICT`.
- Self-delete знеособлює персональні дані, завершує сесії, зберігає ігри та заявки.
- Гра без заявок видаляється фізично. Гра із заявками скасовується; FINISHED із історією не стирається.

### Історія заявок, leave, cooldown, сповіщення
- Додано незмінну історію `GameApplicationEvent`. Поточний статус лишається на `GameApplication`; повторна заявка більше не стирає попередні рішення.
- Гравець зі статусом APPROVED може вийти (`LEFT`), місце звільняється, авто-FULL може знову відкритися.
- Після виключення майстром повторна заявка блокується на `REMOVAL_COOLDOWN_DAYS` (типово 7).
- Короткі внутрішні сповіщення LFG: нова заявка, схвалення, відхилення, виключення, вихід. Це не окремий notification service.

### Строк зберігання після знеособлення
- Персональні дані стираються одразу: email, ім’я, пароль, аватар, біо, токени, сесії, закладки, сповіщення.
- Знеособлений рядок `User` (`anonymizedAt`) і історія участі зберігаються без автоматичного строку очищення, бо від них залежить історія інших учасників.
- Політику зафіксовано в політиці приватності та у відповіді self-delete. Окремого юридичного строку в днях немає: автоочищення не запускається.

### Останній адміністратор
- Пониження, self-delete і будь-яка втрата останнього активного ADMIN блокуються на сервері в транзакції з `SELECT … FOR UPDATE`.
- Окремого admin block/delete user endpoint зараз немає; якщо з’явиться, має викликати той самий helper.

### Час і сортування
- Абсолютний момент лишається UTC в `timestamp without time zone`. Старі значення не переінтерпретовувались.
- Додано `Game.timeZone` з default `Europe/Kyiv` для наявних рядків.
- Спільні frontend-утиліти форматують подію в її зоні; для старих записів — `Europe/Kyiv`.
- Публічний список і головна: майбутні/без дати → минулі незавершені → FINISHED; далі `startsAt`, `createdAt`, `id`. Фільтр до pagination. DRAFT/CANCELLED у публічній видачі немає.

## 4. Змінені файли

Backend:
- `apps/backend/prisma/schema.prisma`
- `apps/backend/prisma/migrations/20261229200000_game_integrity/migration.sql`
- `apps/backend/prisma/migrations/20261229200000_game_integrity/rollback.sql`
- `apps/backend/prisma/migrations/20261229210000_application_history_leave/migration.sql`
- `apps/backend/prisma/migrations/20261229210000_application_history_leave/rollback.sql`
- `apps/backend/src/app.module.ts`
- `apps/backend/src/modules/notifications/*`
- `apps/backend/src/modules/games/games.controller.ts`
- `apps/backend/src/config/env.validation.ts`
- `apps/backend/src/common/security/app-throttler.guard.ts`
- `apps/backend/src/modules/games/game-lifecycle.ts`
- `apps/backend/src/modules/games/game-sort.ts`
- `apps/backend/src/modules/games/game-occupancy.ts`
- `apps/backend/src/modules/games/games.service.ts`
- `apps/backend/src/modules/games/dto/create-game.dto.ts`
- `apps/backend/src/modules/home/home.service.ts`
- `apps/backend/src/modules/users/last-admin.ts`
- `apps/backend/src/modules/users/users.service.ts`
- `apps/backend/src/modules/users/users.controller.ts`
- тести: `game-lifecycle.spec.ts`, `game-occupancy.spec.ts`, `app-throttler.guard.spec.ts`, `game-integrity.e2e-spec.ts`, `rate-limit-public.e2e-spec.ts`, `access-control.e2e-spec.ts`, `support/factories.ts`, `support/env.ts`

Frontend:
- `apps/frontend/src/middleware.ts`
- `apps/frontend/src/lib/http.ts`, `api.ts`, `api-error.ts`, `datetime.ts`, `game-lifecycle.ts`, `game-labels.ts`
- `apps/frontend/src/app/games/[slug]/page.tsx`, `games/page.tsx`, `page.tsx`, `error.tsx`, `not-found.tsx`
- `apps/frontend/src/components/ApiErrorState.tsx`, `games/GameForm.tsx`, `games/CatalogGameCard.tsx`, `home/HomeCards.tsx`
- `apps/frontend/src/app/my/games/MyGamesPageClient.tsx`
- `apps/frontend/src/app/my/games/[id]/applications/GameApplicationsPageClient.tsx`
- `apps/frontend/src/app/my/applications/MyApplicationsPageClient.tsx`
- `apps/frontend/src/app/my/notifications/*`
- `apps/frontend/src/app/privacy/page.tsx`
- `apps/frontend/src/app/profile/ProfilePageClient.tsx`
- `apps/frontend/src/components/GameApplyButton.tsx`
- `apps/frontend/src/lib/navigation.ts`
- `apps/frontend/e2e/home-admin.spec.ts`
- тести: `datetime.test.ts`, `game-lifecycle.test.ts`, `home-page.test.tsx`

Інфраструктура:
- `docker-compose.yml`, `docker-compose.prod.yml`
- `.env.example`, `.env.production.example`
- локальний `.env` доповнено ключами proxy/SSR (не комітиться)

## 5. Prisma migrations

Створено безпечну міграцію `20261229200000_game_integrity`:
- додає `Game.timeZone TEXT NOT NULL DEFAULT 'Europe/Kyiv'`;
- змінює `Game.masterId` і `GameApplication.userId` на `ON DELETE RESTRICT`;
- не видаляє ігри, заявки чи користувачів.

Застосовано локально через `prisma migrate deploy` до `inrium` і автоматично в тестах до `inrium_test`. Дані не скидалися.

Додатково створено безпечну міграцію `20261229210000_application_history_leave`:
- додає статус `LEFT`, `User.anonymizedAt`, `GameApplication.removedAt`;
- створює `GameApplicationEvent` і `Notification`;
- для вже існуючих заявок записує один початковий рядок історії з поточним статусом;
- не видаляє ігри, заявки чи користувачів.

Rollback: `apps/backend/prisma/migrations/20261229200000_game_integrity/rollback.sql` і `apps/backend/prisma/migrations/20261229210000_application_history_leave/rollback.sql`.
Перед застосуванням на середовищі з даними: `scripts/backup.sh`.
Destructive migrations не запускались. `prisma migrate reset` не використовувався.

Вплив на наявні дані:
- timestamps не зсунуті;
- існуючі ігри отримали `timeZone = Europe/Kyiv`;
- FK більше не дозволяє hard delete користувача, доки є його ігри/заявки;
- уже видалені раніше акаунти міграція не відновлює;
- локальна БД після другої міграції зберегла 3 ігри, 29 користувачів і 2 заявки; для заявок створено 2 початкові події історії.

## 6. Transition matrix

Ручні переходи:

| З \ До | DRAFT | OPEN | FULL | IN_PROGRESS | FINISHED | CANCELLED |
| --- | --- | --- | --- | --- | --- | --- |
| DRAFT | — | так | ні | ні | ні | так |
| OPEN | так | — | так | так | ні | так |
| FULL | ні | так | — | так | ні | так |
| IN_PROGRESS | ні | ні | ні | — | так | так |
| FINISHED | ні | ні | ні | ні | — | ні |
| CANCELLED | ні | ні | ні | ні | ні | — |

Створення дозволене лише як `DRAFT` або `OPEN`.
Автосинхронізація OPEN↔FULL не є ручним переходом і не чіпає FINISHED/CANCELLED/IN_PROGRESS/DRAFT.

Політика дати:
- минула дата не означає FINISHED;
- після `startsAt` нові заявки заборонені, доки майстер не перенесе дату;
- статус без рішення майстра не змінюється.

## 7. Правила capacity

- Зайнятість рахується лише за APPROVED.
- `maxPlayers` не може стати меншим за кількість APPROVED.
- Якщо OPEN і `approvedCount >= maxPlayers` → FULL.
- Якщо FULL виник автоматично через заповнений склад і майстер збільшив місткість → OPEN.
- Якщо майстер явно поставив FULL при вільному місці, збільшення інших полів або повторне збереження не відкриває набір.
- Зменшення місткості нижче складу → HTTP 400 з текстом на кшталт «уже схвалено N учасників».
- Паралельний approve останнього місця лишає рівно одного APPROVED.

## 8. Політика видалення

| Дія | Поведінка |
| --- | --- |
| Self-delete | Пароль + `ВИДАЛИТИ`. Останнього активного ADMIN видалити не можна. Сесії, закладки й сповіщення прибираються. Email/ім’я/пароль/біо/аватар знеособлюються, статус `DELETED`, ставиться `anonymizedAt`. Ігри, заявки та історія рішень лишаються. |
| Видалення гри без заявок | Hard delete. |
| Видалення гри із заявками | Скасування, історія зберігається. FINISHED із історією не стирається і не переводиться в CANCELLED автоматично. |
| Hard delete користувача в БД | Заборонений, доки є ігри або заявки (`RESTRICT`). |

Право на видалення персональних даних збережене через знеособлення. Знеособлений рядок і історія участі зберігаються без автоматичного строку очищення, бо від них залежить історія інших учасників. Автоматичного purge немає.

Користувача попереджено в профілі та в confirm видалення гри.

## 9. Rate limit / SSR

Маршрут:
1. Браузер → Next.js `:3000`.
2. RSC читає API через `BACKEND_URL` і додає `X-Inrium-Internal` + перевірений client IP.
3. Браузерний `/api` іде через rewrite; middleware прибирає внутрішні заголовки.
4. Backend довіряє `TRUSTED_PROXY_HOPS` і не бере довільний клієнтський `X-Forwarded-For` як єдине джерело правди без цієї конфігурації.

Ліміти за замовчуванням:
- мутації / auth: 100 / 60 с;
- публічне читання: 300 / 60 с;
- login brute-force ліміти AuthService не змінювались.

Перевірка 130 переглядів не робилась через підняття ліміту до 100000.

## 10. Час і сортування

Зберігання: UTC-момент у `timestamp without time zone`.
API: ISO-8601.
Відображення: зона події `Game.timeZone`, fallback `Europe/Kyiv`.
DST перевірено для весняного й осіннього переходів Europe/Kyiv.
Старі timestamps не переписувались.

Сортування публічних списків:
1. майбутні та без дати;
2. минулі незавершені;
3. FINISHED;
4. `startsAt ASC NULLS LAST`, `createdAt DESC`, `id ASC`.

## 11. Результати тестів

| Перевірка | Результат |
| --- | --- |
| Backend unit + e2e на `inrium_test` | PASS: 23 suites, 411 passed, 4 skipped |
| Capacity 1→4, 4→1, concurrent approve | PASS |
| Transition matrix / past apply / cancelled approve | PASS |
| Self-delete зберігає ігри, знеособлює профіль | PASS |
| Last admin + concurrent demote | PASS |
| 130 GET `/api/games/:slug` при лімітах 100/300 | PASS: 130×200, 0×404 |
| Live 130× `GET http://localhost:3000/games/test` | PASS: 130× HTTP 200, сторінка гри відкривається |
| Live missing slug | PASS: HTTP 404 |
| Frontend unit | PASS: 117 tests |
| Typecheck backend + frontend | PASS |
| Docker production build frontend/backend | PASS |
| Docker health backend/frontend | PASS |
| Playwright auth, games-filters, theme, більшість home | PASS: 69/70 |
| Історія рішень / leave / cooldown / сповіщення | PASS |
| Self-delete ставить `anonymizedAt` | PASS |
| Playwright `home-admin` проти живої БД | PASS: 3/3 після backup; банер відновлено |
| Playwright editorial hero | FAIL на живому стеку: у БД уже є кастомний банер, тому `.home-hero-editorial` не рендериться. Це не регресія бізнес-логіки; дизайн головної не змінювався. |
| Live `/my/notifications`, історія заявки GM, privacy | PASS |

## 12. Що лишилося невирішеним

- Повторна заявка після CANCELLED/REJECTED/REMOVED/LEFT досі оновлює той самий рядок через unique `(gameId, userId)`. Попередні рішення зберігаються в `GameApplicationEvent`.
- Немає окремого admin endpoint блокування користувача; last-admin helper готовий для нього.
- `sortedPublicIds` спочатку збирає id за фільтром, потім сортує/сторінкує. Для поточного обсягу цього достатньо; окремий SQL-фільтр у тому ж запиті можна зробити пізніше.
- Playwright-перевірка editorial hero залежить від живого банера локальної БД.
- Політика приватності лишається чернеткою: оператор, контакти й частина юридичних реквізитів ще не заповнені власником.

## 13. Наступний етап

Не входило в цей етап і лишається далі:
- повна модель permissions;
- кампанії, чат, календар, платежі;
- комплексний notification service поза короткими LFG-сповіщеннями.

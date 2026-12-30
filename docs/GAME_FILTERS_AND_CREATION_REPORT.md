# INRIUM: розширені параметри ігор, створення наборів і фільтрація

Дата: 29 грудня 2026. Репозиторій: `D:\inrium`. Коміт, push і production deployment не виконувалися.

Повний цикл реалізовано так: майстер задає систему, місткість, вартість і придатність для новачків під час створення або редагування гри, а гравець знаходить цю гру серверними фільтрами в каталозі `/games` і в компактному блоці на головній.

## 1. Які нові параметри додано

- `Game.isPaid` — boolean, за замовчуванням `false`.
- `Game.priceMinor` — ціле число в мінімальних одиницях валюти (копійки/центи).
- `Game.currency` — `UAH` | `USD` | `EUR`.
- `Game.priceUnit` — `SESSION` | `CAMPAIGN` | `PLAYER_SESSION`.
- `Game.beginnerFriendly` — boolean, за замовчуванням `false`.
- Обчислювані поля відповіді API: `capacity`, `occupied`, `available`, `canApply`.
- Query-параметри каталогу: `occupancy`, `isPaid`, `beginnerFriendly` (разом із уже наявними `gameSystemId`, `search`, `status`, `page`, `limit`).

Платежі, платіжні сервіси й фінансові транзакції не додавалися. Вартість — лише інформаційний параметр оголошення.

## 2. Які поля вже існували

Повторно не створювалися:

- `Game.gameSystemId` і модель `GameSystem`.
- `Game.maxPlayers`.
- Заявки `GameApplication` зі статусами `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`, `REMOVED`.
- Статуси гри `DRAFT`, `OPEN`, `FULL`, `IN_PROGRESS`, `FINISHED`, `CANCELLED`.
- Публічна видимість списку: `OPEN`, `FULL`, `IN_PROGRESS`, `FINISHED`.
- `GameForm`, каталог `/games`, `GameCard` / картки головної, `/games/[slug]`, `GET /api/games`, ownership через `findOwnedOrAdmin`.

Друга таблиця ігрових систем не створювалася. Каталог Kits не повертався. Фільтри на `/systems` не додавалися.

## 3. Які Prisma migrations створено

Безпечна міграція:

`apps/backend/prisma/migrations/20261229170000_game_filters/migration.sql`

Вона:

- створює enum `GamePriceUnit`;
- додає колонки з безпечними default для наявних рядків;
- не видаляє ігри;
- не змінює структуру інших моделей;
- не використовує `prisma migrate reset`.

На локальній БД міграція застосована. Колонки `isPaid` і `beginnerFriendly` мають `NOT NULL DEFAULT false`. Стара гра `тест` після міграції відображається як безкоштовна і не позначена як гра для новачків.

Індекс за `gameSystemId` уже існував. Додаткові індекси не додавалися: фільтри `isPaid` / `beginnerFriendly` — boolean, а заповненість рахується за заявками.

## 4. Які API endpoints змінено

Змінено переважно ігровий API, без змін HttpOnly cookie auth, CSRF, ACL, ролей і refresh:

- `GET /api/games` — типізований `GameQueryDto`, серверна фільтрація, стабільна пагінація і `total`.
- `GET /api/games/:slug` — повертає вартість, `beginnerFriendly` і заповненість.
- `POST /api/games` і `PATCH /api/games/:id` — приймають нові параметри; ownership checks збережені.
- Відповіді створення, редагування, manage-списків і блоку ігор головної також містять нові поля та occupancy.

Некоректні query (`occupancy=maybe`, `isPaid=maybe`, `beginnerFriendly=yes`, `page=0`) дають `400`. Параметри не передаються в Prisma без валідації DTO.

Правила approve і місткості не змінювалися: транзакція як і раніше блокує рядок гри через `SELECT … FOR UPDATE`. Паралельний approve двох заявок на гру з `maxPlayers = 1` у backend-тесті дає один `200` і один `409`.

## 5. Як працюють комбіновані фільтри

Каталог `/games` читає фільтри з URL і передає їх у `GET /api/games`. Фільтрація серверна і застосовується до всього результату до пагінації, а не лише до поточної сторінки карток.

Параметри поєднуються логічним І:

- `gameSystemId`
- `occupancy`
- `isPaid`
- `beginnerFriendly`
- `search` (назва або опис)
- `status`, якщо передано публічний статус

Приватні `DRAFT` і `CANCELLED` не потрапляють у публічний список навіть із новими параметрами. Порожній результат показує окремий empty state. Кнопка «Скинути фільтри» очищає query. Back/Forward браузера відновлює попередній набір фільтрів, бо стан живе в URL.

На головній компактна панель використовує ті самі query-параметри. Запит іде з `limit: 6` уже після фільтрації, тож ліміт карток не відсікає потрібні ігри до фільтра. Посилання «Усі ігри» передає вибрані фільтри в `/games`.

На ширині до 767 px фільтри каталогу й головної згортаються в кнопку «Фільтри ігор».

## 6. Як розраховується заповненість

- `capacity` = `maxPlayers` (або `null`, якщо ліміту немає).
- `occupied` = кількість заявок зі статусом `APPROVED`.
- `available` = `max(0, capacity - occupied)`.
- `PENDING` і `REJECTED` місця не займають.

`canApply` істинне лише для `OPEN`, якщо є вільне місце або ліміт не заданий.

Фільтри заповненості:

- **Усі ігри** — без додаткової умови.
- **Є вільні місця** — гра, на яку ще можна подати заявку (`canApply`).
- **Майже заповнені** — `OPEN` і 1–2 вільні місця.
- **Набір закрито** — заявку подати не можна. `FINISHED` із вільними місцями лишається в цьому фільтрі, але не вважається повним складом: `available` показує реальну кількість вільних місць.

Картка й деталі не показують кнопку заявки, якщо `canApply = false` або статус не `OPEN`.

## 7. Як відображається вартість

- Безкоштовна гра: **Безкоштовно**.
- Платна: сума, валюта й одиниця, наприклад `150 грн за сесію`.

Збереження йде в `priceMinor`, без floating-point. У формі майстер вводить суму в основних одиницях; UI конвертує її в мінорні.

Валідація:

- вартість не може бути від'ємною;
- платна гра вимагає вартість, валюту з підтримуваного списку й одиницю оплати;
- безкоштовна гра очищає поля оплати.

На картці вартість видно до відкриття деталей.

## 8. Як позначаються ігри для новачків

У формі є прапорець «Підходить для новачків» із поясненням: «Майстер готовий приймати гравців без досвіду в цій системі».

Для нових ігор default — `false`. Для старих записів підтверджена придатність не вигадується.

Бейдж **Для новачків** показується на картці й деталях лише коли параметр увімкнений.

Каталог підтримує:

- Усі
- Для новачків
- Не позначені як для новачків

## 9. Які сторінки та компоненти змінено

Backend:

- `apps/backend/prisma/schema.prisma`
- `apps/backend/src/modules/games/game-occupancy.ts`
- `apps/backend/src/modules/games/game-payment.ts`
- `apps/backend/src/modules/games/dto/game-query.dto.ts`
- `apps/backend/src/modules/games/dto/create-game.dto.ts`
- `apps/backend/src/modules/games/games.service.ts`
- `apps/backend/src/modules/home/home.service.ts`

Frontend:

- `apps/frontend/src/components/games/GameForm.tsx` — групи «Основне», «Набір гравців», «Вартість», «Публікація»; одна форма для створення й редагування.
- `apps/frontend/src/components/games/GameFilters.tsx`
- `apps/frontend/src/components/games/CatalogGameCard.tsx`
- `apps/frontend/src/components/home/HomeCards.tsx`
- `apps/frontend/src/components/GameApplyButton.tsx`
- `apps/frontend/src/app/games/page.tsx`
- `apps/frontend/src/app/games/[slug]/page.tsx`
- `apps/frontend/src/app/page.tsx`
- `apps/frontend/src/lib/game-display.ts`
- `apps/frontend/src/lib/game-filters.ts`
- `apps/frontend/src/lib/api.ts`
- `apps/frontend/src/styles/games.css`

Під час редагування форма відновлює збережені значення. Перемикання безкоштовна/платна не скидає введену ціну в межах сесії форми. Ownership checks збережені.

Структура головної змінена лише інтеграцією компактних фільтрів у блок ігор. Редактор банерів, auth, CSRF, ACL і ролі не змінювалися.

## 10. Результати тестів

| Перевірка | Результат |
|---|---|
| Backend lint / typecheck | PASS |
| Backend Jest, 19 suites | PASS: 375 passed, 4 skipped |
| `test/games-filters.e2e-spec.ts`: система, заповненість, paid/free, beginner, комбінації, порожній результат, пагінація, приватні ігри, некоректний query, старі записи, паралельний approve | PASS |
| `test/game-occupancy.spec.ts` | PASS |
| Frontend typecheck | PASS |
| Frontend lint | PASS |
| Frontend Vitest, 12 files | PASS: 111 tests |
| Docker production build frontend (`next build` в образі) | PASS |
| Docker health: postgres, backend, frontend | PASS, healthy |
| API smoke `node scripts/smoke-api.mjs http://localhost:3000` | PASS: 20/20 |
| Той самий smoke на `http://127.0.0.1:3000` | FAIL: 8 перевірок auth через Origin ≠ `CORS_ORIGIN` (`localhost`) |
| Playwright `e2e/games-filters.spec.ts`, Edge | PASS: 3/3 |
| E2E: GM створює платну гру для новачків → PLAYER знаходить фільтрами → деталі → заявка | PASS |
| E2E: гра зі статусом `FULL` без кнопки заявки | PASS |
| Overflow 320 / 375 / 390 / 768 / 1024 / 1440 на `/`, `/games`, `/games/test`, `/games?isPaid=true` | PASS, горизонтального overflow немає |
| Overflow форми `/my/games/new` на 375 | PASS |
| Host `next build` окремо від Docker | NOT RUN |
| Повний Playwright-набір (`auth`, `admin`, `home`, `theme`) у цьому етапі | NOT RUN |
| Firefox / Safari / фізичний телефон | NOT RUN |

Живий API після перевірок: `GET /api/games?occupancy=maybe` → `400`. Каталог `/systems` не містить ігрових фільтрів.

## 11. Скриншоти desktop/mobile

Каталог:

- `docs/screenshots/game-filters/catalog-desktop.png`
- `docs/screenshots/game-filters/catalog-filtered-desktop.png`
- `docs/screenshots/game-filters/catalog-mobile-viewport.png`
- `docs/screenshots/game-filters/catalog-mobile-filters-open.png`
- `docs/screenshots/game-filters/catalog-mobile.png`

Головна:

- `docs/screenshots/game-filters/home-desktop.png`
- `docs/screenshots/game-filters/home-mobile.png`

Деталі гри:

- `docs/screenshots/game-filters/game-detail-desktop.png`
- `docs/screenshots/game-filters/game-detail-mobile.png`

Форма майстра:

- `docs/screenshots/game-filters/game-form-desktop.png`
- `docs/screenshots/game-filters/game-form-mobile.png`

Після e2e локальний каталог очищено від тестових ігор `E2E …`. На скріншотах лишилася вихідна гра `тест`.

## 12. Відомі обмеження

- Оплата лишається інформаційною: сервіс не приймає гроші й не веде транзакції.
- Нульова вартість для платної гри формально дозволена (`priceMinor >= 0`).
- Якщо `maxPlayers` не заданий, гра вважається без обмеження місць; фільтр «Майже заповнені» такі ігри не включає, бо немає числа вільних місць.
- «Набір закрито» означає неможливість подати заявку, а не обов'язково повний склад.
- Фільтр заповненості спочатку збирає id через SQL за кількістю `APPROVED`, потім перетинає їх із публічним `where`. Для поточного обсягу каталогу цього достатньо; окремий covering index не додавався.
- На головній заповненість задається прапорцем «Тільки з вільними місцями», а не повним списком із чотирьох режимів каталогу.
- Smoke-скрипт треба ганяти на `http://localhost:3000`: origin `127.0.0.1` не збігається з локальним `CORS_ORIGIN`.
- Повний регресійний Playwright-набір і host-side `next build` у цьому етапі не запускалися.
- Коміт, push і production deployment не виконувалися.

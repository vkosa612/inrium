# INRIUM — звіт про захищене staging-розгортання

Дата: 2026-12-30
Середовище: закритий staging, не production.
Статус розгортання на сервері: **BLOCKED** (немає SSH-доступу).

Цей документ не містить SSH-паролів, staging-паролів, паролів БД, JWT/CSRF секретів чи інших облікових даних.

## 1. GitHub repository та commit

- Репозиторій: https://github.com/vkosa612/inrium
- Remote: `origin` → `https://github.com/vkosa612/inrium.git`
- Робоча гілка: `homepage-portal-redesign`
- Перевірений commit: `b5f58ed721210b29d40fff55a73e35b4f76f97c4`
- Повідомлення: `Add game filters, application history, leave cooldown, and integrity safeguards.`
- Push гілки `homepage-portal-redesign`: виконано без force.
- `origin/main` на момент звіту лишається на `d5eba35661ce657f6f1ebf6ecdb93eba05804a75`. Розгортання має брати саме перевірений commit `b5f58ed721210b29d40fff55a73e35b4f76f97c4`, а не `main`.

Перевірки перед push:

| Перевірка | Результат |
| --- | --- |
| Frontend lint / typecheck / tests | PASS (117 тестів) |
| Backend lint / build / scripts | PASS |
| Backend tests | PASS (411 passed, 4 skipped) |
| Docker production build frontend + backend | PASS |
| Host `next build` на Windows | FAIL на symlink `standalone` (`EPERM`); компіляція пройшла. Production-збірка підтверджена Docker. |
| `git diff --check` | PASS |
| Gitleaks по staged/новому commit | PASS |
| Gitleaks по git history | Лише публічні тестові фікстури в `apps/backend/test/*`, уже наявні в історії GitHub. Реальних секретів середовища немає. |

Залишкові локальні файли після commit: `docs/screenshots/` (документаційні знімки, не потрібні для runtime). `.env` лишається локальним і gitignored.

## 2. Відомості про сервер без секретів

Цільовий хост: `79.76.105.99`
SSH-користувач: `kosenko`

Повна інвентаризація ОС, Docker, firewall і systemd **не виконана**: SSH відхилено.

Зовнішня перевірка з робочої станції:

- TCP/22 відкритий.
- TCP/80 відкритий, HTTP відповідає `nginx/1.24.0 (Ubuntu)` і робить 301 на HTTPS того ж IP.
- TCP/443 відкритий.
- TCP/3000, TCP/4200, TCP/5432 з інтернету не приймають з’єднання.
- Сервер пропонує лише `publickey`. Парольна SSH-автентифікація не пропонується.
- Локальних SSH-ключів користувача немає; `ssh-agent` недоступний.
- Спроба `ssh kosenko@79.76.105.99` завершилась `Permission denied (publickey)`.
- SSH-конфігурацію сервера не змінювали. Обхід автентифікації не виконувався.

TLS на IP: сертифікат Let’s Encrypt виданий на DNS-імена, не на IP. Перевірка `https://79.76.105.99/` завершується помилкою невідповідності імені сертифіката. Це очікувано: звичайний DNS-сертифікат Let’s Encrypt не є валідним сертифікатом для голої IP-адреси.

Сертифікат origin (без секретів):

- Subject: `CN=inrium.org.ua`
- Issuer: Let’s Encrypt
- SAN: `blog.inrium.org.ua`, `dev.inrium.org.ua`, `inrium.org.ua`, `www.inrium.org.ua`
- Строк: 2026-11-14 … 2027-02-12

## 3. Перелік чинних сервісів

Повна карта `сервіс → контейнер/процес → порт → домен → Docker network → volume` **недоступна без SSH**.

Зовнішня карта, яку вдалося підтвердити без входу на сервер:

| Сервіс | Процес / ознака | Порт | Домен / маршрут | Docker network | Volume |
| --- | --- | --- | --- | --- | --- |
| SSH | невідомо без SSH | 22 | `79.76.105.99` | невідомо | невідомо |
| Reverse proxy | `nginx/1.24.0 (Ubuntu)` | 80 → 443 | IP і відомі імена | невідомо | невідомо |
| Публічний сайт ІНРІУМ | Next.js за nginx / Cloudflare | 443 | `https://inrium.org.ua/` | невідомо | невідомо |
| www | nginx 301 | 443 | `https://www.inrium.org.ua/` → apex | невідомо | невідомо |
| Блог | WordPress (`X-Pingback`) | 443 | `https://blog.inrium.org.ua/` | невідомо | невідомо |
| Dev-хост | Next.js, той самий публічний сайт ІНРІУМ | 443 | `https://dev.inrium.org.ua/` | невідомо | невідомо |

Публічний DNS цих імен зараз указує на Cloudflare (`104.21.29.140`, `172.67.149.64`), не безпосередньо на origin IP. Origin відповідає тим самим іменам при запиті з правильним SNI на `79.76.105.99`.

`https://inrium.org.ua/`, `https://blog.inrium.org.ua/` і `https://dev.inrium.org.ua/` після GitHub push відповідали HTTP 200 з валідним TLS. Це чинні сайти організації ІНРІУМ. Їх не можна перезаписувати staging-розгортанням нового застосунку з цього репозиторію.

Команди `docker ps`, `docker compose ls`, `ss -tulpn`, `df -h`, `free -h` на сервері не виконувались через відсутність SSH.

## 4. Схема розміщення INRIUM

Цільова схема, яку слід застосувати після появи SSH-доступу:

```text
Internet
  → Cloudflare (чинний публічний DNS)
  → nginx на origin :443
  → окремий staging virtual host
  → reverse-proxy auth
  → INRIUM frontend на 127.0.0.1:<вільний порт>
  → INRIUM backend у внутрішній Docker network
  → окремий PostgreSQL без публікації порту
```

Рекомендований каталог: `/opt/inrium`, якщо після SSH підтвердяться права й вільне місце. Інакше — інший окремий каталог, що не перетинається з чинними проєктами.

На момент звіту каталог, Compose-проєкт і контейнери нового INRIUM на сервері **не створювались**.

## 5. Docker Compose project name

Заплановане ім’я: `inrium-staging`.

На сервері не запускалось.

## 6. Шляхи конфігурацій

Заплановані шляхи після SSH:

- код і Compose: `/opt/inrium`
- секрети staging: `/opt/inrium/.env` з правами лише для власника процесу, поза Git
- reverse proxy: окремий файл віртуального хоста чинного nginx, після резервної копії
- htpasswd / hash staging-користувача: поза Git, не в цьому звіті
- backup: окремий каталог на кшталт `/opt/inrium/backups`

Локальні приклади в репозиторії:

- `docker-compose.yml`
- `docker-compose.prod.yml`
- `docker/nginx/nginx.conf.example`
- `.env.example`
- `.env.production.example`
- `scripts/backup.sh`
- `scripts/restore.sh`

## 7. Порти й Docker networks

Поточний production-безпечний Compose уже передбачає:

- PostgreSQL без публікації порту на хост
- backend без публікації порту на хост
- frontend на `${FRONTEND_BIND:-127.0.0.1}:${FRONTEND_PORT:-3000}`

Для staging на спільному сервері порт `3000` не можна займати наосліп: спочатку потрібна інвентаризація `ss -tulpn`. Якщо `127.0.0.1:3000` зайнятий, frontend слід прив’язати до іншого вільного loopback-порту.

Окремі Docker network і volumes мають належати лише проєкту `inrium-staging`. Чужі network/volume не чіпати.

## 8. Спосіб HTTPS

Публічний HTTPS для нового staging **не вмикався**.

Причини:

1. Немає SSH, тож не можна безпечно додати virtual host.
2. Запит на голу IP-адресу не проходить перевірку сертифіката.
3. Імена `inrium.org.ua`, `www.inrium.org.ua`, `blog.inrium.org.ua`, `dev.inrium.org.ua` уже зайняті чинними сайтами. Їх не можна перепризначити під новий staging.
4. Для окремого staging-імені потрібен DNS і сертифікат. Доступу до DNS у цій сесії немає.

Небезпечні обходи не застосовувались:

- Basic Auth через публічний HTTP не відкривався.
- Перевірка TLS не вимикалась як готове рішення.
- Чинний nginx не змінювався.

Після SSH безпечний варіант: окремий піддомен, якого ще немає серед зайнятих імен, DNS на origin або через Cloudflare, валідний сертифікат, HTTPS-only, і лише тоді reverse-proxy auth.

Поки цього немає, допустимий лише локальний доступ через SSH-тунель до loopback frontend. SSH-тунель зараз теж недоступний.

## 9. Спосіб staging-авторизації

Зовнішній staging-захист на сервері **не налаштовувався**.

Після появи SSH і валідного HTTPS:

- окремий користувач reverse proxy, не SSH-логін і не адміністратор INRIUM;
- унікальний криптографічно стійкий пароль;
- на nginx — `auth_basic` з hash у файлі поза Git;
- захист усіх маршрутів нового застосунку: `/`, `/games`, `/news`, `/articles`, `/systems`, `/communities`, `/admin`, `/login`, `/register`, `/api/*`, `/_next/*`, `/uploads/*`;
- внутрішній login/cookie/CSRF INRIUM лишаються другим шаром і не замінюються Basic Auth.

Пароль staging у цьому звіті відсутній, бо обліковий запис не створювався.

## 10. Інструкція deployment/update

Виконувати лише після SSH-доступу ключем і повторної інвентаризації.

1. Підтвердити, що `origin/homepage-portal-redesign` містить `b5f58ed721210b29d40fff55a73e35b4f76f97c4` або новіший перевірений commit.
2. На сервері зняти карту контейнерів, портів, nginx і диску. Не зупиняти чужі сервіси.
3. Створити окремий каталог і Compose project `inrium-staging`.
4. Згенерувати нові staging-секрети на сервері. Не копіювати локальний `.env`.
5. Не використовувати production credentials і не підключатися до чужої PostgreSQL.
6. Якщо немає валідного HTTPS-імені, не публікувати frontend і не вмикати Basic Auth назовні. За потреби слухати лише `127.0.0.1`.
7. `docker compose -p inrium-staging ... up -d --build`
8. Застосувати Prisma migrations без reset.
9. Не запускати demo seed і не використовувати `Admin12345!`.
10. Додати nginx vhost лише після backup конфігурації, `nginx -t` і плану відкату.
11. Оновлення: отримати новий перевірений commit, перезібрати лише `inrium-staging`, знову `prisma migrate deploy`, перевірити health і чинні сайти.

Production overlay вимагає `https://` для `SITE_URL`/`CORS_ORIGIN`. Staging без TLS не можна називати production і не можна маскувати вимкненням перевірок.

## 11. Інструкція backup/restore

Після появи стека:

```bash
# на сервері, з каталогу проєкту inrium-staging
scripts/backup.sh /opt/inrium/backups
```

Backup має включати PostgreSQL volume і uploads volume.

Restore перевіряти лише на окремій тестовій БД, не на робочій і не на чужих базах:

```bash
scripts/restore.sh
```

На момент звіту серверний backup нового стека не створювався, бо стек не розгортався.

## 12. Інструкція rollback

Оскільки на сервері нічого не змінювалось, відкат інфраструктури не потрібен.

Майбутній rollback лише змін INRIUM:

1. Не виконувати `docker compose down` глобально і не робити `docker system prune`.
2. Зупинити лише project `inrium-staging`.
3. Повернути backup nginx-файла, якщо vhost уже додавали; перевірити `nginx -t`; reload nginx.
4. За потреби підняти попередній перевірений commit того ж Compose-проєкту.
5. Не видаляти чужі volumes, networks і каталоги.

## 13. Результати перевірок

| Перевірка | Результат |
| --- | --- |
| GitHub push перевіреного commit | PASS |
| Secret scan перед push | PASS |
| Frontend lint/typecheck/tests | PASS |
| Backend lint/build/tests | PASS |
| Docker production build | PASS |
| Host Windows `next build` standalone | FAIL (`EPERM` symlink); не блокує Docker-артефакт |
| SSH на `79.76.105.99` | BLOCKED (`publickey`, ключа немає) |
| Повна інвентаризація сервера | BLOCKED |
| Ізольоване Docker-розгортання INRIUM | NOT RUN |
| Контейнери INRIUM healthy | NOT RUN |
| PostgreSQL/backend не відкриті назовні | NOT RUN на новому стеку; ззовні 4200/5432 закриті |
| HTTPS staging нового застосунку | BLOCKED |
| Зовнішня staging-авторизація | NOT RUN |
| Внутрішній INRIUM login на staging | NOT RUN |
| Persistence після restart | NOT RUN |
| Backup/restore нового стека | NOT RUN |
| Чинні публічні сайти після GitHub push | PASS (HTTP 200 / 301, TLS verify ok) |
| Порівняння Docker/портів сервера до і після | BLOCKED (немає SSH; змін на сервері не було) |

## 14. Відомі блокери

1. **SSH BLOCKED.** Сервер приймає лише public key. На робочій станції немає ключа користувача `kosenko`. Пароль, навіть якщо він існує, сервер зараз не приймає. Увімкнення парольної SSH-автентифікації було б зміною SSH-конфігурації і не виконувалось.
2. **Повна інвентаризація BLOCKED** без SSH: невідомі ОС-деталі, RAM/CPU/disk, Docker, зайняті внутрішні порти, systemd, firewall, каталоги проєктів.
3. **Deployment NOT RUN / BLOCKED** до появи SSH. Розгортати наосліп не можна: на origin уже працюють nginx і кілька сайтів.
4. **Публічний HTTPS staging BLOCKED** без SSH, без вільного DNS-імені та без сертифіката для нового staging-host. IP-адреса не має валідного сертифіката. Зайняті імена `inrium.org.ua`, `www`, `blog`, `dev` не можна віддавати новому застосунку.
5. **Публічна Basic Auth не вмикалась**, бо немає захищеного HTTPS staging-входу.
6. **`origin/main` не оновлювався** цим завданням; перевірений код є на `homepage-portal-redesign`.

Для продовження потрібні:

- SSH private key, доданий для `kosenko@79.76.105.99`, без зміни sshd;
- після інвентаризації — вільний loopback-порт і каталог;
- окреме DNS-ім’я для staging і TLS;
- підтвердження, що новий vhost не зачіпає чинні сайти.

До виконання цих умов сервер лишається без змін з боку цього завдання.

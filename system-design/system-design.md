# System design: Mintbinder

- **Статус:** актуально на 29.11.2026 (бекенд v0.6.0)
- **Автори:** команда Flux (бекенд — Юрій, застосунок — Женя)

## 1. Що будуємо

Мобільний застосунок для колекціонерів карток (старт — Pokémon TCG):
1. **Скан:** фото картки → AI розпізнає → кандидати з каталогу.
2. **Ціна з джерелом:** ринкова ціна TCGplayer/Cardmarket.
3. **«Чи варто грейдити»:** розрахунок очікуваної вартості після PSA проти продажу без грейду.
4. **Портфель:** колекція, її вартість, прибуток/збиток.

Монетизація — підписка (Free з лімітом сканів → PRO). Ціль бізнесу — $500K виручки на місяць.

## 2. Вимоги

**Функціональні**

| # | Вимога | Де реалізовано |
|---|---|---|
| F1 | Вхід без реєстрації, далі прив'язка Google/Apple | Supabase Auth (анонімний вхід + OAuth), бекенд перевіряє JWT |
| F2 | Розпізнати картку з фото | `POST /scan` → Claude (vision) → TCGdex |
| F3 | Ціна картки з джерелом | `GET /price/{id}` → TCGdex (TCGplayer, Cardmarket) |
| F4 | Порада щодо грейдингу | `POST /grade-advice` (чиста доменна логіка) |
| F5 | Портфель: CRUD, вартість, P&L | `/portfolio…` |
| F6 | Ліміт безкоштовних сканів (пейвол) | `FREE_SCANS_PER_MONTH`, код помилки `free_scan_limit` |
| F7 | Експорт і видалення даних | `/me/export`, `DELETE /me` |
| F8 | Каталог за категоріями: Pokémon, One Piece, Magic, Yu-Gi-Oh!, Lorcana, спорт | `GET /sets?category=`, `GET /sets/{id}/cards` → TCGdex / JustTCG / CardSight AI (ADR-0014) |

**Нефункціональні**

| Атрибут | Ціль MVP | Ціль після запуску |
|---|---|---|
| Доступність | best effort (безкоштовні тарифи) | 99.5% / місяць |
| Затримка | p95 < 300 мс для всього, крім `/scan`; `/scan` — p95 < 8 с (визначає модель) | те саме |
| Узгодженість | портфель — сильна (одна БД); ціни — до 24 год застарілості | те саме |
| Безпека | OWASP Top 10:2025, мінімізація даних, GDPR-права | + аудит, алерти |
| Вартість | ≈ $0 інфраструктури + оплата Claude за скани | інфраструктура ≪ 10% виручки |
| Спостережуваність | логи, метрики, трейси, алерти | + SLO-дашборди |

## 3. Архітектура

**Модульний моноліт** (ADR-0002): один сервіс FastAPI з чіткими шарами (ADR-0007). Зовнішні сервіси — через адаптери.

```mermaid
flowchart LR
    subgraph Client["Застосунок (Expo / React Native)"]
        UI[UI] --> SB[supabase-js]
    end

    subgraph Supabase
        AUTH[Auth: анонімний вхід, Google, Apple]
        PG[(Postgres)]
    end

    subgraph API["flux-api (Render, Docker)"]
        MW[Middleware: request_id, метрики, заголовки безпеки, CORS]
        R[Routes]
        S[Services: Scan, Portfolio, Account]
        D[Domain: грейд, оцінка портфеля]
        REPO[Repositories]
        ADP[Adapters: Claude, TCGdex, JWKS]
        MW --> R --> S
        S --> D
        S --> REPO
        S --> ADP
    end

    SB -- "вхід / оновлення токена" --> AUTH
    UI -- "HTTPS + Bearer JWT" --> MW
    ADP -- "JWKS (публічні ключі)" --> AUTH
    REPO -- "SQL (TLS, pooler)" --> PG
    ADP -- "фото → структурований JSON" --> CLAUDE[Anthropic Claude API]
    ADP -- "каталог і ціни" --> TCG[TCGdex API]
    ADP -- "інші ігри (ціни raw)" --> JT[JustTCG API]
    ADP -- "спорт (raw, PSA)" --> CS[CardSight AI API]

    API -. "/metrics" .-> PROM[Prometheus / Grafana]
    API -. "OTLP трейси" .-> TEMPO[Grafana Tempo]
    API -. "ERROR → бот" .-> TG[Telegram]
    API -. "JSON-логи stdout" .-> LOGS[Render logs → Loki]
```

**Шари коду** (детально — [`../docs/backend_architecture.md`](../docs/backend_architecture.md)):
- `routes` — лише HTTP;
- `services` — сценарії, залежать від інтерфейсів (`ports`);
- `domain` — чисті правила без IO;
- `integrations` — адаптери Claude, TCGdex, PokemonPriceTracker, JustTCG, CardSight AI, mock;
- `repositories` — SQL;
- `container.py` — збирання залежностей.

## 4. Потік запиту

### 4.1 Вхід і скан картки

```mermaid
sequenceDiagram
    autonumber
    actor U as Користувач
    participant App as Застосунок
    participant Auth as Supabase Auth
    participant API as flux-api
    participant DB as Postgres
    participant AI as Claude API
    participant Cat as TCGdex

    App->>Auth: signInAnonymously() (перший запуск)
    Auth-->>App: access token (JWT, ~1 год) + refresh token
    U->>App: фото картки
    App->>API: POST /scan (multipart) + Authorization: Bearer JWT
    API->>API: request_id, rate limit (10/хв), перевірка JWT (JWKS у кеші)
    API->>DB: користувач (створити при першому вході) + подія user_signed_up
    API->>API: розмір ≤ 8 МБ, тип за вмістом (JPEG/PNG/WebP/GIF)
    API->>DB: скільки сканів цього місяця (ліміт Free)
    alt ліміт вичерпано
        API->>DB: подія scan_limit_reached
        API-->>App: 429 code=free_scan_limit → пейвол
    else є скани
        API->>AI: фото + промпт, structured output (CardReading)
        AI-->>API: назва, сет, номер, впевненість, токени
        API->>Cat: пошук за назвою і номером (+ деталі сету, кеш)
        Cat-->>API: кандидати
        API->>DB: ОДНА транзакція: scan_logs + activity_events(scan_completed)
        API-->>App: 200 reading + candidates + scans_left
    end
    U->>App: обирає правильну картку
    App->>API: GET /price/{card_id}
    API->>Cat: картка з цінами (або з кешу, TTL 24 год)
    API-->>App: ціни з джерелом
```

### 4.2 Портфель

```mermaid
sequenceDiagram
    participant App as Застосунок
    participant API as flux-api
    participant DB as Postgres
    participant Cat as TCGdex (через кеш)

    App->>API: POST /portfolio {card_id, quantity, condition} + X-Device-Id
    API->>Cat: перевірити картку, взяти назву/сет/фото
    API->>DB: ОДНА транзакція: portfolio_items + activity_events
    API-->>App: 201 позиція з поточною вартістю

    App->>API: GET /portfolio
    API->>DB: позиції користувача (WHERE user_id = device_id або sub з токена)
    par ціни паралельно (≤ 10 одночасно, кожна картка — один раз)
        API->>Cat: ціна картки A
        API->>Cat: ціна картки B
    end
    API-->>App: позиції + total_value + P&L (картки без ціни — окремо)
```

## 5. API

Повний контракт з прикладами — [`../api/CONTRACT.md`](../api/CONTRACT.md).

| Метод і шлях | Вхід | Призначення |
|---|---|---|
| `GET /health/live` | — | процес живий (перезапуск контейнера) |
| `GET /health/ready` | — | готовий до трафіку (БД відповідає) |
| `GET /metrics` | токен | метрики Prometheus |
| `POST /scan` | опційно | фото → розпізнавання + кандидати |
| `GET /price/{card_id}` | — | ціни картки |
| `POST /grade-advice` | — | чи варто грейдити |
| `GET /portfolio` | так | колекція і вартість |
| `POST /portfolio` | так | додати картку |
| `DELETE /portfolio/{item_id}` | так | видалити картку |
| `GET /me`, `GET /me/export`, `DELETE /me` | так | профіль, експорт, видалення |

**Помилки** — один формат: `{"detail", "code", "request_id"}`. `code` стабільний і машинний (`free_scan_limit`, `unauthorized`, `rate_limited`, `database_unavailable`…). 429 і 503 мають `Retry-After`.

**Стиль:** REST + JSON, версія API в `/openapi.json`. Зміни контракту лише додаванням полів; ламкі зміни — через `/v2`.

## 6. Дані

### 6.1 Схема БД

```mermaid
erDiagram
    users ||--o{ portfolio_items : "має (ON DELETE CASCADE)"
    users |o--o{ scan_logs : "робить (ON DELETE SET NULL)"
    users |o--o{ activity_events : "генерує (ON DELETE SET NULL)"

    users {
        varchar64 id PK "sub з JWT Supabase (UUID)"
        bool is_anonymous
        varchar30 auth_provider "google, apple, anonymous"
        timestamptz created_at
        timestamptz last_seen_at "оновлюється не частіше 5 хв"
    }
    portfolio_items {
        int id PK
        varchar64 user_id FK "індекс"
        varchar64 card_id "ID картки джерела"
        varchar16 category "CHECK pokemon, onepiece, magic, yugioh, lorcana, sports"
        varchar200 name
        varchar200 set_name
        varchar500 image
        int quantity "CHECK >= 1"
        numeric12_2 purchase_price "USD"
        varchar10 condition "CHECK raw або graded"
        varchar20 grade_company
        varchar10 grade
        varchar50 variant
        timestamptz created_at
        timestamptz updated_at
    }
    scan_logs {
        int id PK
        varchar64 user_id FK "nullable, індекс"
        timestamptz created_at "індекс"
        bool mock
        bool success
        varchar300 error
        varchar20 category
        varchar200 name
        float confidence
        varchar64 top_candidate_id
        varchar60 model
        int input_tokens
        int output_tokens
        numeric10_6 cost_usd
        int duration_ms
    }
    activity_events {
        int id PK
        varchar64 user_id FK "nullable, індекс"
        varchar50 name "індекс (name, created_at)"
        json props "без особистих даних"
        timestamptz created_at
    }
```

**Принципи:**
- **Мінімізація.** Email, ім'я і фото профілю живуть у Supabase Auth, не тут. Фото карток не зберігаються.
- **Гроші — `Numeric(12, 2)`**, округлення до центів на вході.
- **RLS увімкнено на всіх таблицях.** Data API Supabase доступу не має, бекенд — власник таблиць.
- **Міграції — Alembic.** CI проганяє їх з нуля на SQLite і Postgres, а `alembic check` перевіряє, що моделі й схема збігаються.

### 6.2 Транзакції

Рівень ізоляції — Postgres за замовчуванням (**READ COMMITTED**). Сесія БД — одна на запит; репозиторії роблять явний `commit()` до відповіді клієнту.

| Операція | Що в одній транзакції | Чому так |
|---|---|---|
| Додати картку | `INSERT portfolio_items` + `INSERT activity_events` | позиція і подія або обидві є, або жодної |
| Видалити картку | `INSERT activity_events` + `DELETE portfolio_items` | те саме |
| Змінити картку | `UPDATE portfolio_items` | одна таблиця |
| Скан (успіх) | `INSERT scan_logs` + `INSERT activity_events` | журнал вартості й аналітика узгоджені |
| Скан (помилка моделі) | `INSERT scan_logs(success=false)` + подія | невдалі скани не зараховуються в ліміт |
| Перший вхід | `INSERT users` (при гонці — `IntegrityError` → читаємо існуючого), потім окремо подія | ідемпотентно для одночасних перших запитів |
| Видалити акаунт | подія без `user_id` + `DELETE users` → каскад: портфель видаляється; скани й події — `SET NULL` | одна транзакція: або все, або нічого |
| Термін зберігання | `UPDATE scan_logs SET user_id = NULL WHERE created_at < now() - 365 days` | пакетна операція (cron) |

**Відомі компроміси:**
- **Ліміт Free** перевіряється читанням перед сканом. Два одночасні скани одного користувача можуть перевищити ліміт на 1. Ціна помилки — один зайвий скан (≈ центи). Як виправити, коли стане важливо: лічильник у рядку користувача з `SELECT … FOR UPDATE` або атомарний `UPDATE … RETURNING`.
- **Зовнішні виклики (Claude, TCGdex) — поза транзакцією.** Транзакцію не тримаємо відкритою під час мережевого запиту на 5 с, бо це заблокувало б з'єднання з пулу.

## 7. CAP і узгодженість

Система — **одна первинна БД Postgres в одному регіоні**, а сервер API не має власного стану. За CAP при мережевому розділенні обираємо між узгодженістю (C) і доступністю (A):

| Дані | Вибір | Поведінка при розділенні / збої | Обґрунтування |
|---|---|---|---|
| Портфель, користувачі, журнал сканів | **CP** | БД недоступна → `503 database_unavailable` + `Retry-After`, readiness падає, приходить алерт. Без «тихих» розбіжностей | гроші й колекція користувача: краще «спробуй за хвилину», ніж неправильна вартість чи зниклі картки |
| Ціни карток (кеш TCGdex, JustTCG, CardSight) | **AP** | Джерело недоступне → беремо з кешу: пам'ять процесу, далі Postgres (`cache_entries`), навіть якщо запис старший за 24 год; для нової картки — позиція «без ціни», список однаково повертається | ціна колекційної картки змінюється за дні, а не за секунди |
| Ключі JWT (JWKS) | **AP з межею** | Supabase недоступний → перевіряємо кешованими ключами; без ключів — 503 (fail closed) | вхід не має ламатися через короткий збій, але без перевірки не пускаємо нікого |
| Rate limit | **AP** | лічильники в пам'яті кожного інстансу; при кількох інстансах ліміт приблизний | захист від флуду, а не облік грошей |

**PACELC** (коли збою немає): для портфеля — **консистентність понад затримку** (читаємо з первинної БД); для цін — **затримка понад консистентність** (кеш).

## 8. Зовнішні сервіси

| Сервіс | Для чого | Що віддаємо | Якщо недоступний | Ліміти й вартість |
|---|---|---|---|---|
| **Supabase Auth** | вхід (анонімний, Google, Apple), видача JWT | нічого (бекенд лише читає JWKS) | кешовані ключі → після закінчення кешу 503 | безкоштовний тариф (ліміти MAU — перевірити на сторінці цін Supabase) |
| **Supabase Postgres** | основна БД | дані портфеля, журнали | `503`, readiness ✗, алерт | безкоштовний тариф має обмеження розміру і може ставити проєкт на паузу при неактивності (перевірити) → Pro для запуску |
| **Anthropic Claude API** | розпізнавання фото | фото картки | скан → 502/503, логується як невдалий; ліміт не з'їдає | оплата за токени; вартість скану міряє `scan_costs` |
| **TCGdex** | каталог і ціни Pokémon | ID і назви карток | скан без кандидатів; портфель «без ціни»; кеш | безкоштовно, без SLA → ризик (ADR-0006) |
| **Render** | хостинг контейнера | — | — | free засинає після простою → платний інстанс для запуску |
| **GitHub / Actions** | код, CI, Dependabot | код | деплой відкладається | безкоштовно для приватного репо в межах хвилин |
| **Telegram Bot API** | сповіщення про ERROR | текст помилки + request_id (без особистих даних) | сповіщення губляться, застосунок працює | безкоштовно |
| **Grafana Cloud** (опційно) | метрики, трейси, логи | технічні метрики | дашборди недоступні | безкоштовний тариф |

Далі в планах: RevenueCat або StoreKit / Play Billing (оплата PRO), каталог спортивних карток.

## 9. Оцінка навантаження (back-of-the-envelope)

Розрахунок від цілі **$500K/міс** [гіпотеза]:
- середній чек ≈ $5/міс → ≈ **100K платників**;
- конверсія в оплату ≈ 4% → ≈ **2.5M активних користувачів на місяць**;
- DAU ≈ 15% → ≈ **375K**;
- скани: 3 на активного користувача на день → ≈ **1.1M сканів на добу ≈ 13/с у середньому, ≈ 40/с у пік**;
- портфель і ціни: ≈ 5 відкриттів на день → ≈ **22 запити/с**, пік ≈ 70/с.

| Ресурс | Розрахунок | Висновок |
|---|---|---|
| CPU API | скан — це очікування мережі (async), а не CPU | 2–4 інстанси по 1 CPU тримають пік; горизонтальне масштабування |
| Claude | 1.1M сканів/добу × вартість скану | **головна стаття витрат**; потрібні ліміти Free, кеш повторних сканів, дешевша модель для простих карток |
| TCGdex | ~22 запити/с, але з кешем за картками | гарячий набір (~50K карток) поміщається в кеш; Redis при кількох інстансах |
| `portfolio_items` | 2.5M × ~50 карток | ≈ 125M рядків, ~25 ГБ — Postgres упорається з індексом за `user_id` |
| `scan_logs` + `activity_events` | 1.1M + ~3M рядків/добу | ≈ 1.5B/рік → партиціювання за місяцем, знеособлення й архівація |
| З'єднання з БД | інстанси × пул 5–15 | через Supabase pooler (PgBouncer) |

На MVP і демо навантаження — одиниці запитів за хвилину. Архітектура не вимагає переписування до рівня цілі.

## 10. Етапи розвитку

| Етап | Коли | Інфраструктура | Що додаємо |
|---|---|---|---|
| **0. MVP / демо** | зараз → 07.12 | Render free + Supabase free (розгорнуто 30.11); SQLite локально | скан, ціни, грейд, портфель, вхід, спостережуваність |
| **1. Запуск** | перші 10K користувачів | Render платний (без сну), Supabase Pro, Telegram-алерти, Grafana Cloud | оплата PRO, ліміт Free, PSA 9/10, push про ціни |
| **2. Ріст** | 100K+ MAU | 2+ інстанси, Redis (rate limit, кеш), Postgres read replica | черга задач (оновлення цін, `price_snapshots`), графік вартості, спортивні картки |
| **3. Ціль $500K/міс** | ~2.5M MAU | автоскейлінг, партиціювання журналів, CDN для зображень | асинхронний конвеєр сканів (черга + воркери), кеш повторних сканів, власна або дешевша модель для частини карток, ще регіони за потреби |

## 11. Обмеження

- **Час:** захист 07.12.2026; бекенд пише одна людина, застосунок — одна.
- **Бюджет:** безкоштовні тарифи до запуску; оплачуємо лише Claude.
- **Залежність від зовнішніх API:** у TCGdex немає SLA; джерела цін грейдованих карток ще немає; API TCGplayer закритий для нових розробників.
- **Затримка скану** — секунди (модель vision); UX має показувати прогрес.
- **Правила сторів:** видалення акаунта в застосунку обов'язкове (зроблено); оплата цифрових підписок — через IAP або дозволене посилання на веб.
- **Приватність:** GDPR (ЄС), фото проходять через Anthropic — це має бути в політиці конфіденційності.
- **Один регіон** (Frankfurt) — для США додаткова затримка ≈ 100 мс; прийнятно до етапу 3.

## 12. Відмовостійкість

| Збій | Що бачить користувач | Що бачимо ми |
|---|---|---|
| Claude недоступний або перевантажений | «Сервіс розпізнавання недоступний», скан не зараховано | метрика `flux_scans_total{result="failed"}`, алерт `ScanFailuresSpike` |
| TCGdex недоступний | скан без кандидатів; у портфелі частина карток без ціни | `flux_upstream_errors_total{service="tcgdex"}`, алерт `UpstreamErrors` |
| БД недоступна | «спробуй за хвилину» (503) | readiness ✗, Telegram, алерт `FluxApiDown` / `HighErrorRate` |
| Supabase Auth недоступний | працює до закінчення кешу ключів (10 хв), далі 503 | лог `JWKS unavailable` → Telegram |
| Шторм запитів або атака | 429 з `Retry-After` | `flux_rate_limited_total`, `AuthFailuresSpike` |
| Скани коштують забагато | — | алерт `ScanBudgetBurn` (> $5/год) |
| Падіння процесу | Render перезапускає за `/health/live` | лог, алерт |

Таймаути на всі зовнішні виклики (10 с), повтори транспорту (2), graceful shutdown (20 с).

## 13. Спостережуваність

ADR-0009. Що є в коді:
- **Логи:** JSON у stdout (`LOG_FORMAT=json`). Поля: `request_id`, `trace_id`, псевдонім користувача, маршрут, статус, тривалість. Збирає Render log stream → Loki / Better Stack / Filebeat.
- **Метрики Prometheus** (`/metrics`): HTTP (запити, затримка, помилки за кодом), скани (результат, час, токени, вартість), безпека (невдалі входи, 429), зовнішні сервіси, продуктові події.
- **Трейси OpenTelemetry:** HTTP → етапи скану → SQL → вихідні HTTP. Вмикаються `OTEL_EXPORTER_OTLP_ENDPOINT`.
- **Алерти:**
  - Telegram-бот на кожен ERROR — дедуплікація 10 хв, не більше 10 на хвилину;
  - правила Prometheus → Alertmanager → Telegram (`ops/`).
- **Health:** `/health/live`, `/health/ready`.
- **Продуктова аналітика:** таблиця `activity_events` і звіт `python -m app.scripts.activity --days 7` — активні й нові користувачі, воронка «скан → портфель», упирання в ліміт.
- **Локально:** `docker compose --profile observability up` → Prometheus `:9090`, Grafana `:3000` (готовий дашборд «Flux API»), Alertmanager `:9093`.

## 14. Безпека

Коротко (детально — [`../docs/security.md`](../docs/security.md)):
- **Вхід:** JWT Supabase перевіряється через JWKS; ID користувача береться лише з токена; RLS на всіх таблицях.
- **Захист від помилкової конфігурації:** перевірка налаштувань продакшну при старті, заголовки безпеки.
- **Захист від зловживань:** rate limit, перевірка фото за вмістом.
- **Ланцюг постачання:** залежності з хешами, `pip-audit`, Dependabot.

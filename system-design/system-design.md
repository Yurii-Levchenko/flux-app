# System design: Mintbinder

- **Статус:** актуально на 09.12.2026, після захисту 07.12.2026 (бекенд v0.6.0, 19 міграцій, 579 тестів)
- **Автори:** команда Flux (бекенд — Юрій, застосунок — Женя і Юрій)

## 1. Що будуємо

Застосунок для колекціонерів карток (старт — Pokémon TCG; також One Piece, Magic, Yu-Gi-Oh!, Lorcana і спорт):
1. **Скан:** фото картки → Claude vision → кандидати з каталогу потрібної гри.
2. **Ціна з джерелом:** raw (TCGplayer, Cardmarket, JustTCG, CardSight AI) і PSA 9 / 10 (продажі eBay).
3. **«Чи варто грейдити»:** очікувана вартість після PSA мінус тариф PSA проти продажу raw.
4. **Колекція:** картки, їхня вартість, вішліст, теги, історія цін.
5. **Спільнота:** профіль, друзі, івенти (як у Luma), чати.

Монетизація — підписка: **Basic** $9,99/міс ($59,99/рік) і **Trader** $19,99/міс ($119,99/рік). Зараз пейвол демо: тариф зберігається на пристрої, оплата не підключена. Ціль бізнесу — $500K виручки на місяць.

## 2. Вимоги

**Функціональні**

| # | Вимога | Де реалізовано |
|---|---|---|
| F1 | Вхід без реєстрації, далі акаунт | `X-Device-Id` (UUID пристрою) → користувач `device-<uuid>`; email і пароль — Supabase Auth, бекенд перевіряє JWT; `POST /me/claim-device` переносить дані пристрою в акаунт. Google / Apple — пізніше |
| F2 | Розпізнати картку з фото | `POST /scan` → Claude vision → каталог гри (`scan_catalog.py`) |
| F3 | Ціна картки з джерелом | `GET /price/{card_id}?category=` → TCGdex / PokemonPriceTracker / JustTCG / CardSight AI |
| F4 | Порада щодо грейдингу | `POST /grade-advice` (доменна логіка `domain/grading.py` + автоматичні ціни) |
| F5 | Колекція: додати, список з вартістю, видалити | `/portfolio…` |
| F6 | Ліміт сканів (пейвол) | Застосунок: 3 безкоштовні скани без тарифу (лічильник на пристрої). Бекенд: `FREE_SCANS_PER_MONTH`, код `free_scan_limit` — на проді вимкнено (`0`) |
| F7 | Експорт і видалення даних (GDPR) | `GET /me/export`, `DELETE /me` (разом із входом у Supabase Auth) |
| F8 | Каталог за категоріями | `GET /sets?category=`, `GET /sets/{id}/cards` (ADR-0014) |
| F9 | Історія цін (Trader) | `GET /price-history/{card_id}`; власні щоденні знімки (`price_snapshots`) |
| F10 | Соцфункції | профіль, пошук людей, друзі, вішліст і теги (`/marks`), збережені сети |
| F11 | Івенти | `/events…`: стрічка, міста, RSVP, запрошення, співорганізатори, анонси; створювати — лише Trader (у застосунку) |
| F12 | Чати | `/chats…`: особисті й групові, фото групи, непрочитані; нові повідомлення — опитуванням (`after_id`) |

**Нефункціональні**

| Атрибут | Ціль MVP | Ціль після запуску |
|---|---|---|
| Доступність | best effort (безкоштовні тарифи, сон Render) | 99.5% / місяць |
| Затримка | p95 < 300 мс для всього, крім `/scan`; `/scan` — p95 < 8 с (визначає модель) | те саме |
| Узгодженість | колекція — сильна (одна БД); ціни — до 24 год застарілості | те саме |
| Безпека | OWASP Top 10:2025, мінімізація даних, GDPR-права | + аудит, алерти |
| Вартість | ≈ $0 інфраструктури + Claude ≈ $0,001 за скан | інфраструктура ≪ 10% виручки |
| Якість | 579 тестів, покриття ≈ 99%, mypy strict | те саме |

## 3. Архітектура

**Модульний моноліт** (ADR-0002): один сервіс FastAPI з чіткими шарами (ADR-0007). Зовнішні сервіси — через адаптери за інтерфейсами (`services/ports.py`).

```mermaid
flowchart LR
    subgraph Client["Застосунок Expo (iOS, Android, веб)"]
        UI[UI, expo-router] --> SB[supabase-js]
        UI --> APIC["api.ts: X-Device-Id або Bearer, тайм-аут 70 с"]
    end

    Client -. "той самий код (expo export)" .-> WEB["mintbinder-web<br/>статичний сайт на Render"]

    subgraph Supabase
        AUTH[Auth: email і пароль]
        PG[(Postgres)]
    end

    subgraph API["flux-api (Render, Docker, Frankfurt)"]
        MW[Middleware: request_id, метрики, заголовки безпеки, CORS, rate limit]
        R[Routes]
        S["Services: Scan, Pricing, Grading, Portfolio, Account, Social, Events, Chats, PriceHistory"]
        D[Domain: грейдинг, оцінка колекції, коди сетів]
        REPO[Repositories]
        CACHE["Дворівневий кеш: пам'ять + cache_entries"]
        ADP["Adapters: Claude, TCGdex, PokemonPriceTracker, JustTCG, CardSight AI, Scryfall, optcgapi, Supabase Admin"]
        MW --> R --> S
        S --> D
        S --> REPO
        S --> CACHE --> ADP
    end

    SB -- "вхід / оновлення токена" --> AUTH
    APIC -- "HTTPS" --> MW
    ADP -- "JWKS, видалення акаунта" --> AUTH
    REPO -- "SQL (TLS, pooler 6543)" --> PG
    CACHE -- "кеш, що переживає сон" --> PG
    ADP -- "фото → structured JSON" --> CLAUDE[Anthropic Claude API]
    ADP -- "Pokémon en/ja: каталог, raw" --> TCG[TCGdex]
    ADP -- "PSA 9/10" --> PPT[PokemonPriceTracker]
    ADP -- "One Piece, Magic, Yu-Gi-Oh!, Lorcana" --> JT[JustTCG]
    ADP -- "спорт: raw, PSA" --> CS[CardSight AI]
    ADP -- "фото Magic / One Piece" --> IMG[Scryfall, optcgapi]

    GHA[GitHub Actions cron 06:17 UTC] -- "POST /price-history/snapshot" --> MW
    API -. "ERROR → бот" .-> TG[Telegram, група команди]
    API -. "/metrics, OTLP трейси" .-> OBS[Prometheus / Grafana / Tempo]
    API -. "JSON-логи stdout" .-> LOGS[Render logs]
```

**Шари коду** (детально — [`../docs/backend_architecture.md`](../docs/backend_architecture.md)):
- `api/routes` — лише HTTP (12 модулів, ≈ 60 ендпоінтів);
- `services` — сценарії, залежать від інтерфейсів (`ports`);
- `domain` — чисті правила без IO;
- `integrations` — адаптери зовнішніх API і mock;
- `repositories` — SQL;
- `container.py` — збирання залежностей (DI).

## 4. Потоки даних

### 4.1 Скан картки

```mermaid
sequenceDiagram
    autonumber
    actor U as Користувач
    participant App as Застосунок
    participant API as flux-api
    participant DB as Postgres
    participant AI as Claude (Haiku 5.5)
    participant Cat as Каталог гри

    U->>App: фото картки (камера, JPEG quality 0.7)
    App->>App: є тариф або безкоштовні скани? (3 на пристрої)
    App->>API: POST /scan (multipart) + X-Device-Id або Bearer JWT
    API->>API: request_id, rate limit (10/хв), JWT через JWKS (кеш 10 хв)
    API->>DB: користувач (створити при першому запиті)
    API->>API: розмір ≤ 8 МБ, тип за вмістом (JPEG / PNG / WebP / GIF)
    API->>DB: ліміт місяця (якщо FREE_SCANS_PER_MONTH > 0)
    API->>AI: фото + промпт, structured output CardReading
    AI-->>API: категорія, назва (і name_en), сет, номер, мова, HP, грейд, впевненість, токени
    API->>Cat: кандидати: Pokémon — TCGdex en/ja (сет → назва+номер → назва+HP → назва), One Piece / Magic / Yu-Gi-Oh! / Lorcana — JustTCG, спорт — CardSight AI
    Cat-->>API: кандидати (каталог недоступний → порожній список, скан не падає)
    API->>DB: ОДНА транзакція: scan_logs (токени, вартість, мс) + activity_events
    API-->>App: 200 reading + candidates + scans_left
    App->>App: spendFreeScan() — лише після успішної відповіді
    U->>App: обирає правильну картку
```

### 4.2 Ціна і «чи грейдити»

```mermaid
sequenceDiagram
    participant App as Застосунок
    participant API as flux-api
    participant C as Кеш (пам'ять → cache_entries)
    participant Src as TCGdex / PPT / JustTCG / CardSight
    participant DB as Postgres

    App->>API: GET /price/{card_id}?category=pokemon
    API->>C: картка і ціни (TTL 24 год)
    alt немає або застаріло
        C->>Src: запит (тайм-аут 10 с, 2 повтори)
        Src-->>C: raw (TCGplayer USD, Cardmarket EUR) + PSA 9/10
    end
    API->>DB: знімок ціни за сьогодні (price_snapshots, один на день)
    API-->>App: ціни з джерелом і датою
    App->>API: POST /grade-advice {card_id, category, condition}
    API-->>App: вердикт: PSA 9/10 × ймовірність − тариф PSA за вартістю картки vs raw
```

Щоденно о 06:17 UTC GitHub Actions викликає `POST /price-history/snapshot`: сервер у фоні пише знімки для всіх карток із колекцій і вішлістів (ідемпотентно — раз на добу). Так набирається історія цін для Trader, бо безкоштовні джерела історії не дають.

### 4.3 Колекція і акаунт

```mermaid
sequenceDiagram
    participant App as Застосунок
    participant Auth as Supabase Auth
    participant API as flux-api
    participant DB as Postgres

    App->>API: POST /portfolio {card_id, category, condition, grade…} + X-Device-Id
    API->>DB: ОДНА транзакція: portfolio_items + activity_events
    App->>API: GET /portfolio
    API->>DB: позиції користувача
    par ціни паралельно (≤ 10 одночасно, кожна картка — один раз, через кеш)
        API->>API: ціна картки A, B, …
    end
    API-->>App: позиції + total_value + P&L (картки без ціни — окремо)

    App->>Auth: signUp / signInWithPassword (email)
    Auth-->>App: JWT
    App->>API: POST /me/claim-device (Bearer + X-Device-Id)
    API->>DB: перенести колекцію, теги, сети пристрою в акаунт
```

## 5. API

Повний контракт з прикладами — [`../api/CONTRACT.md`](../api/CONTRACT.md); інтерактивна документація — `/docs` (локально).

| Група | Ендпоінти | Вхід |
|---|---|---|
| Сервіс | `GET /health/live`, `GET /health/ready`, `GET /metrics` (токен) | — |
| Скан | `POST /scan` | пристрій або акаунт |
| Ціни | `GET /price/{card_id}`, `GET /price-history/{card_id}`, `POST /price-history/snapshot`, `GET /fx`, `GET /card-art` | — |
| Грейдинг | `POST /grade-advice` | — |
| Каталог | `GET /sets`, `GET /sets/{id}/cards`, `GET /images/sports/{card_id}` | — |
| Колекція | `GET /portfolio`, `POST /portfolio`, `DELETE /portfolio/{item_id}` | так |
| Акаунт | `GET /me`, `GET /me/export`, `DELETE /me`, `POST /me/claim-device` | так |
| Соцфункції | `/me/profile`, `/users/search`, `/users/{handle}`, `/friends…`, `/marks…`, `/saved-sets…` | так |
| Івенти | `/events`, `/events/cities`, `/events/{id}` + `rsvp`, `invites`, `cohosts`, `announcements` | так (стрічка — для всіх) |
| Чати | `/chats`, `/chats/unread`, `/chats/{id}` + `members`, `avatar`, `leave`, `messages`, `read`; `GET /chat-avatars/{token}.jpg` | так |

**Помилки** — один формат `{"detail", "code", "request_id"}`. `code` стабільний (`free_scan_limit`, `unauthorized`, `rate_limited`, `database_unavailable`…). 429 і 503 мають `Retry-After`. Ліміти: скан — 10/хв, запис — 60/хв.

**Стиль:** REST + JSON. Зміни контракту — лише додаванням полів; ламкі — через `/v2`.

## 6. Дані

### 6.1 Схема БД

Postgres у Supabase, 18 таблиць, 19 міграцій Alembic. Основне ядро:

```mermaid
erDiagram
    users ||--o{ portfolio_items : "CASCADE"
    users |o--o{ scan_logs : "SET NULL"
    users |o--o{ activity_events : "SET NULL"
    users ||--o{ card_marks : "CASCADE"
    users ||--o{ saved_sets : "CASCADE"
    users ||--o| profiles : "CASCADE"
    users ||--o{ friendships : "CASCADE"
    users ||--o{ events : "host, CASCADE"
    events ||--o{ event_attendees : "CASCADE"
    events ||--o{ event_cohosts : "CASCADE"
    events ||--o{ event_announcements : "CASCADE"
    chats ||--o{ chat_members : "CASCADE"
    chats ||--o{ chat_messages : "CASCADE"
    chats ||--o| chat_avatars : "CASCADE"

    users {
        varchar64 id PK "sub з JWT або device-uuid"
        bool is_anonymous
        varchar30 auth_provider
        timestamptz created_at
        timestamptz last_seen_at
    }
    portfolio_items {
        int id PK
        varchar64 user_id FK
        varchar64 card_id
        varchar16 category
        varchar200 name
        int quantity "CHECK >= 1"
        numeric12_2 purchase_price
        varchar10 condition "raw або graded"
        varchar20 grade_company
        varchar10 grade
        varchar4 raw_condition
        date acquired_on
        varchar280 note
    }
    scan_logs {
        int id PK
        varchar64 user_id FK
        bool mock
        bool success
        varchar20 category
        float confidence
        varchar60 model
        int input_tokens
        int output_tokens
        numeric10_6 cost_usd
        int duration_ms
    }
    price_snapshots {
        int id PK
        varchar64 card_id "UNIQUE з day, source, variant"
        date day
        varchar64 source
        varchar40 variant
        varchar3 currency
        numeric market
    }
    cache_entries {
        varchar48 namespace PK
        varchar200 key PK
        text value
        timestamptz fetched_at
    }
```

`price_snapshots` і `cache_entries` не прив'язані до користувачів.

**Принципи:**
- **Мінімізація.** Email і пароль живуть у Supabase Auth, не тут. Фото карток не зберігаються.
- **Гроші — `Numeric`**, округлення до центів на вході.
- **RLS увімкнено на всіх таблицях.** Data API Supabase доступу не має; бекенд — власник таблиць.
- **Міграції — Alembic**, запускаються при старті контейнера (`alembic upgrade head`). Тести щоразу накочують їх з нуля на SQLite і Postgres.

### 6.2 Транзакції

Рівень ізоляції — Postgres за замовчуванням (**READ COMMITTED**). Сесія БД — одна на запит.

| Операція | Що в одній транзакції | Чому так |
|---|---|---|
| Додати картку | `INSERT portfolio_items` + `INSERT activity_events` | позиція і подія або обидві є, або жодної |
| Видалити картку | `INSERT activity_events` + `DELETE portfolio_items` | те саме |
| Скан (успіх) | `INSERT scan_logs` + `INSERT activity_events` | журнал вартості й аналітика узгоджені |
| Скан (помилка моделі) | `INSERT scan_logs(success=false)` + подія | невдалі скани не зараховуються в ліміт |
| Перший запит | `INSERT users` (гонка → `IntegrityError` → читаємо існуючого) | ідемпотентно |
| Перенести пристрій в акаунт | `UPDATE … SET user_id` для колекції, тегів, сетів | дані не губляться і не дублюються |
| Видалити акаунт | подія без `user_id` + `DELETE users` → каскад; скани й події — `SET NULL` | або все, або нічого |

**Відомі компроміси:**
- **Ліміт сканів** перевіряється читанням перед сканом: два одночасні скани можуть перевищити ліміт на 1 (≈ центи). Виправлення — атомарний лічильник (`UPDATE … RETURNING`).
- **Зовнішні виклики — поза транзакцією**, щоб не тримати з'єднання з пулу 5–10 с.

## 7. CAP і узгодженість

Одна первинна БД в одному регіоні, API без власного стану (крім кешу в пам'яті).

| Дані | Вибір | Поведінка при збої | Обґрунтування |
|---|---|---|---|
| Колекція, користувачі, журнал сканів, чати | **CP** | БД недоступна → `503 database_unavailable` + `Retry-After`, readiness ✗, алерт | краще «спробуй за хвилину», ніж неправильна вартість чи зниклі картки |
| Ціни і каталоги | **AP** | джерело недоступне → кеш (пам'ять → `cache_entries`), навіть старший за 24 год; нова картка — «без ціни» | ціна колекційної картки змінюється за дні |
| Ключі JWT (JWKS) | **AP з межею** | кешовані ключі 10 хв; далі 503 (fail closed) | короткий збій не ламає вхід, але без перевірки не пускаємо |
| Rate limit | **AP** | лічильники в пам'яті інстансу | захист від флуду, не облік грошей |

## 8. Зовнішні сервіси

| Сервіс | Для чого | Якщо недоступний | Ліміти й вартість |
|---|---|---|---|
| **Supabase Auth** | вхід email, JWT, видалення акаунта (Admin API) | кешовані ключі → 503 | безкоштовний тариф |
| **Supabase Postgres** | основна БД і кеш | `503`, readiness ✗, алерт | безкоштовний тариф (пауза при неактивності) |
| **Anthropic Claude** (`claude-haiku-5-5`) | розпізнавання фото | скан → 502/503, не зараховується | ≈ $0,001 за скан ([розрахунок](https://github.com/Yurii-Levchenko/flux-knowledge-base/blob/main/docs/04_unit_economics/scan_cost_and_margin.md)) |
| **TCGdex** | каталог Pokémon (en, ja), ціни raw | скан без кандидатів; ціни з кешу | безкоштовно, без SLA (ADR-0006) |
| **PokemonPriceTracker** | PSA 9 / 10 за продажами eBay | без цін з грейдом | 100 кредитів на добу, картка — 2 (ADR-0013) |
| **JustTCG** | One Piece, Magic, Yu-Gi-Oh!, Lorcana | категорія без каталогу | 100 запитів на добу (ADR-0014) |
| **CardSight AI** | спорт: каталог, raw, PSA | категорія без каталогу | 750 запитів на місяць |
| **Scryfall, optcgapi** | фото карток Magic і One Piece | заглушка замість фото | без ключа, кеш 24 год |
| **Render** | `flux-api` (Docker) і `mintbinder-web` (static) | — | free: сон після ~15 хв, перший запит до хвилини |
| **GitHub Actions** | CI, Dependabot, щоденний знімок цін | деплой / знімок відкладається | безкоштовно в межах хвилин |
| **Telegram Bot API** | алерти про ERROR у групу команди | сповіщення губляться, застосунок працює | безкоштовно |

## 9. Оцінка навантаження (back-of-the-envelope)

Від цілі **$500K/міс** і середнього чека **$8,44** ([юніт-економіка](https://github.com/Yurii-Levchenko/flux-knowledge-base/blob/main/docs/04_unit_economics/scan_cost_and_margin.md)) [гіпотеза]:
- ≈ **59K платників**; конверсія ≈ 4% → ≈ **1,5M MAU**; DAU ≈ 15% → ≈ **220K**;
- скани: 3 на активного на день → ≈ **0,67M на добу ≈ 8/с, пік ≈ 25/с**;
- колекція й ціни: ≈ 5 відкриттів на день → ≈ **13 запитів/с, пік ≈ 40/с**.

| Ресурс | Висновок |
|---|---|
| CPU API | скан — це очікування мережі (async), 2–3 інстанси по 1 CPU тримають пік |
| Claude | головна змінна стаття: ≈ $20K/міс при $0,001 за скан → після to-do (§11) ≈ $8K |
| Джерела цін | гарячий набір карток у кеші; при кількох інстансах — Redis і платні ключі |
| `portfolio_items` | 1,5M × ~50 карток ≈ 75M рядків — Postgres з індексом за `user_id` |
| `scan_logs` + `activity_events` | ≈ 1B рядків/рік → партиціювання за місяцем, знеособлення, архів |

На демо навантаження — одиниці запитів на хвилину. Архітектура не вимагає переписування до рівня цілі.

## 10. Ключові рішення

| Рішення | Чому | ADR |
|---|---|---|
| Модульний моноліт на FastAPI | одна людина на бекенді, async для мережевих викликів | 0002, 0007 |
| Postgres + Auth у Supabase | безкоштовно, керовано, JWT через JWKS | 0003, 0004 |
| Claude vision зі structured output | читає будь-яку гру й мову без власної моделі; JSON за схемою | 0005 |
| Каталог за категорією (TCGdex / JustTCG / CardSight) | один інтерфейс `CardCatalog`, джерело міняється без змін у сервісах | 0006, 0014 |
| PSA-ціни — PokemonPriceTracker | API TCGplayer закритий, eBay напряму — дорого | 0013 |
| Вхід без реєстрації (ID пристрою) | скан до реєстрації; акаунт — коли людина цінує колекцію; мінімум особистих даних | 0011 |
| Дворівневий кеш (пам'ять + Postgres), AP для цін | Render засинає — кеш у пам'яті зникає, а ліміти джерел малі | 0012 |
| Чати опитуванням, без WebSocket | безкоштовний Render не тримає довгі з'єднання | — |
| Власні знімки цін cron-ом | безкоштовні джерела історії цін не дають | — |
| Expo: один код для iOS, Android і вебу | веб-версія за QR для суддів без встановлення | 0010 |

## 11. Обмеження і відомі to-do

**Обмеження зараз:**
- **Безкоштовний Render засинає** → перший запит до хвилини (застосунок чекає до 70 с).
- **Тарифи — демо на клієнті.** Сервер не знає тарифу: Trader-фічі й 3 безкоштовні скани обходяться очищенням сховища застосунку.
- **Ліміти безкоштовних ключів** джерел цін (100 на добу, 750 на місяць) — для демо, не для запуску.
- **Один регіон** (Frankfurt), rate limit у пам'яті одного інстансу.
- **Приватність:** фото проходять через Anthropic — зазначено в політиці конфіденційності.

**To-do після захисту:**
1. **Скан дешевше в ≈ 2,5 раза:** вимкнути thinking у `integrations/claude.py` (Haiku 5.5 міркує за замовчуванням) і зменшувати фото в застосунку до ≈ 1000–1280 px (зараз лише JPEG quality 0.7). Спершу — тест точності на 50–100 фото.
2. **Ліміт чесного використання на бекенді:** Basic — 500 сканів на місяць, Trader — 2 000 (за зразком `free_scans_per_month` у `services/scan.py`). Потрібен тариф на сервері.
3. **Оплата і тариф на сервері:** RevenueCat (StoreKit / Play Billing) + веб-checkout; 3 безкоштовні скани — рахувати на бекенді.
4. **Термін зберігання:** `python -m app.scripts.retention` ще не запланований — додати щоденну задачу (як знімок цін).
5. **Запуск:** платний інстанс Render (без сну), Supabase Pro, платні ключі джерел цін, Redis при 2+ інстансах.
6. Вхід Google / Apple; чати через WebSocket або Supabase Realtime; заглушки (sealed, біндери, цінові алерти, bulk-скан).

## 12. Відмовостійкість

| Збій | Що бачить користувач | Що бачимо ми |
|---|---|---|
| Claude недоступний | «Сервіс розпізнавання недоступний», скан не зараховано | `flux_scans_total{result="failed"}`, алерт `ScanFailuresSpike` |
| Джерело цін недоступне | ціна з кешу або «без ціни»; скан без кандидатів | `flux_upstream_errors_total`, алерт `UpstreamErrors` |
| БД недоступна | «спробуй за хвилину» (503) | readiness ✗, Telegram, `FluxApiDown` / `HighErrorRate` |
| Supabase Auth недоступний | працює до кінця кешу ключів (10 хв), далі 503 | лог `JWKS unavailable` → Telegram |
| Шторм запитів | 429 з `Retry-After` | `flux_rate_limited_total`, `AuthFailuresSpike` |
| Скани коштують забагато | — | алерт `ScanBudgetBurn` (> $5/год) |
| Падіння процесу | Render перезапускає за healthcheck | лог, алерт |

Таймаути на зовнішні виклики — 10 с, повтори транспорту — 2, graceful shutdown — 20 с.

## 13. Спостережуваність

ADR-0009:
- **Логи:** JSON у stdout (`LOG_FORMAT=json`): `request_id`, `trace_id`, псевдонім користувача, маршрут, статус, тривалість. Скан логує, що прочитала модель і які кандидати знайшов каталог.
- **Метрики Prometheus** (`/metrics`, за токеном): HTTP, скани (результат, час, токени, вартість), безпека, зовнішні сервіси, продуктові події.
- **Трейси OpenTelemetry:** HTTP → `scan.recognize` / `scan.catalog` → SQL → вихідні HTTP. Вмикаються `OTEL_EXPORTER_OTLP_ENDPOINT`.
- **Алерти в Telegram** (група команди): бот на кожен ERROR (500, недоступна БД, збій JWKS) — дедуплікація 10 хв, не більше 10 на хвилину; правила Prometheus → Alertmanager → Telegram (`ops/`).
- **Продуктова аналітика:** `activity_events` і `python -m app.scripts.activity --days 7`; вартість сканів — `python -m app.scripts.scan_costs`.
- **Локально:** `docker compose --profile observability up` → Prometheus `:9090`, Grafana `:3000`, Alertmanager `:9093`.

## 14. Безпека

Детально — [`../docs/security.md`](../docs/security.md):
- **Вхід:** JWT Supabase через JWKS; ID користувача — лише з токена або `device-<uuid>` (префікс не дає видати себе за акаунт); RLS на всіх таблицях.
- **Конфігурація:** перевірка налаштувань продакшну при старті (`AUTH_MODE=dev` заборонений), заголовки безпеки, CORS лише для `mintbinder-web` і localhost.
- **Зловживання:** rate limit, перевірка фото за вмістом, ліміт 8 МБ.
- **Ланцюг постачання:** залежності з хешами, `pip-audit` у CI, Dependabot.

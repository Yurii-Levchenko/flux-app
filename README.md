# Flux App — Mintbinder

Genesis Warsaw IT School 5.0, Final Project, команда **Flux**. Проєкт захищено **07.12.2026**.

**Mintbinder** — AI-сканер колекційних карток. *Know the value. Seize the moment.* Сфотографував картку → застосунок впізнає її, показує ринкову ціну з джерелом, підказує, чи варто віддавати в грейдинг (PSA), і додає в колекцію з її вартістю. Старт — Pokémon TCG; також One Piece, Magic, Yu-Gi-Oh!, Lorcana і спортивні картки.

Дослідження ринку, конкуренти, юніт-економіка й пітч — у базі знань: https://github.com/Yurii-Levchenko/flux-knowledge-base

## Live

| Що | Адреса |
|---|---|
| Веб-версія застосунку | **https://mintbinder-web.onrender.com** (QR — [`docs/qr/`](docs/qr)) |
| API | **https://flux-api-6s2b.onrender.com** — перевірка [`/health/ready`](https://flux-api-6s2b.onrender.com/health/ready) |
| iOS / Android | Expo Go з `app/` (`npm start` → QR) |

Обидва сервіси — на безкоштовному Render: засинають після ~15 хв без запитів, і перший запит іде до хвилини. Перед демо відкрий `/health/ready` за кілька хвилин.

## Що вміє (стан на 09.12.2026)

| Частина | Стан |
|---|---|
| Скан картки | ✅ Фото → Claude vision (`claude-haiku-5-5`, structured output) → кандидати з каталогу потрібної гри. Без `ANTHROPIC_API_KEY` — mock-режим (завжди Charizard) |
| Ціни | ✅ Pokémon raw — TCGdex (TCGplayer USD, Cardmarket EUR); PSA 9 / 10 — PokemonPriceTracker (продажі eBay). Інші ігри — JustTCG; спорт — CardSight AI (raw і PSA). Історія цін — власні щоденні знімки |
| «Чи грейдити» | ✅ `POST /grade-advice`: PSA 9 / 10 проти raw, тариф PSA за вартістю картки, стан картки |
| Колекція | ✅ Додати (raw або слаб), список з вартістю, видалити; вішліст і теги («шукаю», «продаю»…); збережені сети; експорт / імпорт CSV і JSON |
| Вхід | ✅ Без реєстрації — ID пристрою (`X-Device-Id`); email через Supabase Auth, колекція з пристрою переходить в акаунт (`POST /me/claim-device`); експорт даних і видалення акаунта |
| Тарифи | ⚠️ Демо: **Basic** $9,99/міс і **Trader** $19,99/міс на пейволі, тариф зберігається на пристрої, оплата не підключена. Без тарифу — 3 безкоштовні скани (лічильник на пристрої) |
| Соцфункції | ✅ Профіль (@нік), друзі, івенти як у Luma (стрічка, карта, RSVP, запрошення, співорганізатори, анонси), чати (особисті й групові) |
| Моніторинг | ✅ Health-ендпоінти, JSON-логи, метрики Prometheus, трейси OpenTelemetry, алерти в Telegram |
| Тести | ✅ 579 тестів бекенду, покриття ≈ 99% (CI на SQLite і Postgres) |

Заглушки («coming soon»): sealed, біндери, цінові алерти, bulk-скан, оплата. Список — у [`CLAUDE.md`](CLAUDE.md).

## Як це працює

```mermaid
flowchart LR
    APP["Застосунок Expo<br/>(iOS, Android, веб)"] -- "HTTPS + X-Device-Id або Bearer JWT" --> API["flux-api<br/>FastAPI на Render"]
    APP -- "вхід email" --> AUTH[Supabase Auth]
    API -. "перевірка JWT (JWKS)" .-> AUTH
    API --> DB[(Postgres у Supabase)]
    API -- "фото → JSON" --> CLAUDE[Claude vision]
    API -- "Pokémon: каталог і ціни" --> TCGDEX[TCGdex]
    API -- "PSA 9/10" --> PPT[PokemonPriceTracker]
    API -- "One Piece, Magic, Yu-Gi-Oh!, Lorcana" --> JT[JustTCG]
    API -- "спорт" --> CS[CardSight AI]
    API -- "ERROR" --> TG[Telegram]
    GHA[GitHub Actions cron] -- "щоденний знімок цін" --> API
```

Детально — [`system-design/system-design.md`](system-design/system-design.md).

## Стек

- **Бекенд** (`api/`): Python 3.12, FastAPI, SQLAlchemy 2 (async), Alembic, Pydantic, Anthropic SDK, httpx. ruff, mypy strict, pytest. Docker.
- **Застосунок** (`app/`): Expo SDK 58, expo-router, React Native, react-native-web, TypeScript, supabase-js. Один код для iOS, Android і вебу.
- **Інфраструктура:** Render (Blueprint [`render.yaml`](render.yaml): `flux-api` — Docker, `mintbinder-web` — статичний сайт), Supabase (Postgres + Auth), GitHub Actions (CI, Dependabot, cron знімків цін), Telegram-алерти.

## Структура

| Шлях | Що там |
|---|---|
| [`api/`](api/README.md) | Бекенд. Шари: routes → services → domain / integrations / repositories |
| [`api/CONTRACT.md`](api/CONTRACT.md) | **Контракт API:** ендпоінти, приклади, коди помилок |
| [`app/`](app/README.md) | Застосунок: екрани, дизайн-система, i18n (English / Українська) |
| [`system-design/`](system-design/README.md) | System design і ADR (14 записів про архітектурні рішення) |
| [`docs/`](docs) | [Архітектура коду](docs/backend_architecture.md), [план бекенду](docs/backend_plan.md), [безпека (OWASP Top 10:2025)](docs/security.md), [шпаргалка до захисту](docs/defense-cheatsheet.md) |
| [`ops/`](ops) | Prometheus, Alertmanager, Grafana для локального моніторингу |
| `docker-compose.yml` | API + Postgres локально; профіль `observability` додає моніторинг |
| `.github/` | CI бекенду, щоденний знімок цін, Dependabot |

## Запуск локально

**Бекенд** (`api/`, Python 3.12):

```bash
cd api
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install --require-hashes -r requirements-dev.txt
cp ../.env.example ../.env    # AUTH_MODE=dev; без ANTHROPIC_API_KEY скан у mock-режимі; Supabase не потрібен
alembic upgrade head          # локальна SQLite api/flux.db
uvicorn app.main:app --reload # → http://127.0.0.1:8000/docs
```

Локально вхід не потрібен: користувач — заголовок `X-User-Id`. На сервері цей режим заборонений. Як на сервері (з Postgres) — `docker compose up`.

**Застосунок** (`app/`, Node.js LTS):

```bash
cd app
npm ci
npm run web      # браузер: http://localhost:8081
npm start        # QR-код для Expo Go на телефоні
```

За замовчуванням застосунок ходить на прод-API. Локальний бекенд — `EXPO_PUBLIC_API_URL=http://127.0.0.1:8000` в `app/.env`.

## Змінні оточення

Лише назви; значення — у `.env` (не комітимо) або в панелі Render. Опис кожної — у [`.env.example`](.env.example).

| Група | Змінні |
|---|---|
| Середовище | `ENVIRONMENT`, `LOG_LEVEL`, `LOG_FORMAT`, `CORS_ORIGINS` |
| Автентифікація | `AUTH_MODE`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` (лише старі проєкти HS256) |
| База даних | `DATABASE_URL`, `DATABASE_PGBOUNCER` |
| Скан (Claude) | `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `CLAUDE_INPUT_PRICE_PER_MTOK`, `CLAUDE_OUTPUT_PRICE_PER_MTOK`, `MOCK_MODE`, `FREE_SCANS_PER_MONTH` |
| Ціни й каталоги | `POKEMONPRICETRACKER_API_KEY`, `JUSTTCG_API_KEY`, `CARDSIGHT_API_KEY` |
| Спостережуваність | `METRICS_TOKEN`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_TEST_ALERT` |
| Ліміти | `RATE_LIMIT_SCAN_PER_MINUTE`, `RATE_LIMIT_WRITE_PER_MINUTE` |
| Застосунок (`app/.env`) | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` — потрапляють у код застосунку, тож лише публічні значення |

## Тести й перевірки

```bash
cd api
pytest -q                          # 579 тестів, покриття ≈ 99% (поріг CI — 90%)
ruff format . && ruff check .
mypy app

cd ../app
npm run typecheck                  # 0 помилок
node scripts/i18n-check.mjs        # переклади й множина
```

CI (GitHub Actions) запускається на зміни в `api/**`: ruff, mypy, тести на SQLite і Postgres (кожен прогін накочує міграції з нуля), `pip-audit`, конфіги Prometheus / Alertmanager, збірка Docker і smoke-тест.

## Деплой

- Кожен коміт у `main` Render розгортає автоматично: `flux-api` (Docker, Frankfurt, healthcheck `/health/ready`) і `mintbinder-web` (`npx expo export --platform web`).
- Міграції Alembic запускаються під час старту контейнера.
- Секрети вводяться в панелі Render (`sync: false` у `render.yaml`).
- Щоденний знімок цін — `.github/workflows/price-snapshots.yml` (06:17 UTC, з повторами, бо Render будиться до хвилини).

## Правила

1. **Ключі й паролі — лише в `.env`** або в змінних Render. Публічні значення (адреса Supabase, publishable key) можна тримати в коді.
2. **Гілка на задачу** `<нік>/<тема>` → Pull Request → автор зливає сам, коли CI зелений. У `main` напряму не пушимо: `main` = прод.
3. **Змінюєш відповіді API** — онови `api/CONTRACT.md`.
4. **Перед комітом:** `git diff --staged`. Без секретів і особистих даних.

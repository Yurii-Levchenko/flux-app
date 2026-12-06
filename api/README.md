# api/ — бекенд Flux (Python + FastAPI)

Контракт для застосунку з прикладами — [CONTRACT.md](CONTRACT.md). Інтерактивно — http://127.0.0.1:8000/docs. План розвитку — [../docs/backend_plan.md](../docs/backend_plan.md).

## Запуск локально

```bash
cd api
python -m venv .venv
# Windows: .venv\Scripts\activate    Mac: source .venv/bin/activate
pip install --require-hashes -r requirements-dev.txt
cp ../.env.example ../.env          # AUTH_MODE=dev; без ANTHROPIC_API_KEY — тестовий режим скану
alembic upgrade head                # створює / оновлює схему БД (SQLite: api/flux.db)
uvicorn app.main:app --reload
```

## Через Docker (API + Postgres, як на сервері)

```bash
docker compose up --build           # з кореня репозиторію → http://localhost:8000/docs
```
Міграції запускаються автоматично при старті контейнера.

## Перевірки (те саме робить CI на кожен PR)

```bash
ruff check .            # лінтер (розширений набір правил, див. pyproject.toml)
ruff format .           # форматування (у CI: ruff format --check .)
mypy                    # типи (strict)
pytest --cov            # тести + покриття (мінімум 90%); на Postgres: TEST_DATABASE_URL=postgresql+asyncpg://…
```

## Залежності

Прямі залежності — у `requirements.in` / `requirements-dev.in`. Lock-файли з хешами генеруються:
```bash
uv pip compile requirements.in --universal --python-version 3.12 --generate-hashes -o requirements.txt
uv pip compile requirements-dev.in --universal --python-version 3.12 --generate-hashes -o requirements-dev.txt
pip-audit -r requirements.txt --require-hashes   # відомі вразливості (те саме в CI)
```

## Спостережуваність

| Що | Як |
|---|---|
| Health | `/health/live` (процес), `/health/ready` (БД) |
| Логи | `LOG_FORMAT=json` → stdout з `request_id`, `trace_id`, псевдонімом користувача; збирає Render / Loki / Filebeat |
| Метрики | `GET /metrics` (Prometheus); у продакшні з `METRICS_TOKEN` |
| Трейси | OpenTelemetry, вмикається `OTEL_EXPORTER_OTLP_ENDPOINT` |
| Алерти | `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` — ERROR у чат (перевірка: `TELEGRAM_TEST_ALERT=true` надсилає один тестовий алерт під час старту); правила Prometheus → Alertmanager → Telegram (`../ops/`) |
| Аналітика | `python -m app.scripts.activity --days 7` — активні користувачі, воронка «скан → портфель» |
| Локально | `docker compose --profile observability up` → Grafana http://localhost:3000 (дашборд «Flux API»), Prometheus :9090 |

Архітектура і рішення — [../system-design/](../system-design/README.md).

## Безпека

Автентифікація (Supabase Auth, JWT), авторизація, OWASP Top 10:2025 і захист даних — [../docs/security.md](../docs/security.md).

## Архітектура

Шари залежать лише «вниз», а зовнішні сервіси підключаються через інтерфейси (протоколи). Детально — [../docs/backend_architecture.md](../docs/backend_architecture.md).

```
app/
  main.py            create_app(): middleware, обробник помилок, роути; контейнер створюється в lifespan
  container.py       composition root: єдине місце, що знає конкретні реалізації (Claude, TCGdex, mock)
  api/
    deps.py          DI: сесія БД, користувач (X-Device-Id / токен / X-User-Id), сервіси з контейнера
    routes/          тонкі ендпоінти: валідація входу → виклик сервісу → відповідь
  services/          сценарії: ScanService, PortfolioService, ціни, каталог
    ports.py         інтерфейси: CardRecognizer, CardCatalog, PriceProvider
  domain/            чиста логіка без IO: порада щодо грейду, оцінка портфеля
  integrations/      адаптери: Claude, TCGdex, mock-режим
  repositories/      доступ до БД: UserRepository, PortfolioRepository, ScanLogRepository
  db/                моделі SQLAlchemy, сесія
  schemas/           контракт API (Pydantic)
  auth/              перевірка JWT Supabase (JWKS), Principal
  core/              налаштування, помилки й обробники, кеш, rate limit, заголовки безпеки
  observability/     логи (JSON), метрики Prometheus, трейсинг OTel, Telegram-алерти, middleware
  scripts/           службові скрипти
alembic/             міграції схеми БД
tests/               api/ (HTTP), unit/ (логіка й адаптери), db/ (репозиторії)
```

## База даних

- **SQLAlchemy 2.0 (async)**. Локально й у тестах — SQLite, на сервері — Postgres; перемикається `DATABASE_URL`.
- **Таблиці:** `users` (анонімний ID пристрою), `portfolio_items` (колекція), `scan_logs` (кожен скан: токени, вартість, тривалість, помилки).
- **Змінив модель у `app/db/models.py`** → створи міграцію і перевір її:
  ```bash
  alembic revision --autogenerate -m "що змінено"
  alembic upgrade head
  alembic check           # схема = моделі
  ```

## Вартість сканів (для юніт-економіки)

```bash
python -m app.scripts.scan_costs --days 30
```
Показує кількість справжніх сканів, середню й загальну вартість, токени і час. Вартість рахується, якщо задано `CLAUDE_INPUT_PRICE_PER_MTOK` і `CLAUDE_OUTPUT_PRICE_PER_MTOK`.

## Змінні оточення

| Змінна | За замовчуванням | Опис |
|---|---|---|
| `ENVIRONMENT` | `local` | `production` вмикає перевірку безпечної конфігурації, HSTS, TLS до БД, ховає `/docs` |
| `AUTH_MODE` | `supabase` | `supabase` — JWT Supabase; `dev` — `X-User-Id` (лише локально) |
| `DEVICE_AUTH_ENABLED` | `true` | вхід без реєстрації за заголовком `X-Device-Id` (UUID пристрою) |
| `SUPABASE_URL` | — | `https://<project>.supabase.co`; звідси JWKS і `iss` |
| `SUPABASE_JWT_SECRET` | — | Лише для HS256 (старі проєкти) |
| `SUPABASE_SERVICE_ROLE_KEY` | — | Секретний ключ (service_role / `sb_secret_…`), лише в Render. `DELETE /me` видаляє і вхід у Supabase Auth (email, пароль). Без нього видаляються лише наші дані, у лозі старту `auth_admin=False` |
| `RATE_LIMIT_SCAN_PER_MINUTE`, `RATE_LIMIT_WRITE_PER_MINUTE` | `10`, `60` | Ліміти частоти на користувача / IP |
| `DATABASE_SSL` | у продакшні — так | TLS до Postgres |
| `DATABASE_PGBOUNCER` | `false` | `true` для Supabase connection pooler |
| `DOCS_ENABLED` | крім продакшну | Swagger і `/openapi.json` |
| `ANTHROPIC_API_KEY` | — | Ключ Claude API; без нього `/scan` у тестовому режимі |
| `CLAUDE_MODEL` | `claude-opus-5-5` (на проді — `claude-haiku-5-5`) | Модель для розпізнавання |
| `CLAUDE_INPUT_PRICE_PER_MTOK`, `CLAUDE_OUTPUT_PRICE_PER_MTOK` | — | Ціни моделі за 1M токенів, USD — для вартості скану |
| `MOCK_MODE` | `false` | Тестовий режим `/scan` |
| `FREE_SCANS_PER_MONTH` | `0` | Ліміт справжніх сканів на користувача на місяць; 0 — без ліміту |
| `DATABASE_URL` | SQLite `api/flux.db` | `postgresql://…` автоматично перетворюється на драйвер asyncpg |
| `PRICE_CACHE_TTL_SECONDS` | `86400` | Скільки тримати ціни в кеші |
| `DB_CACHE` | `true` | Постійний кеш карток, сетів і цін у таблиці `cache_entries`: пам'ять процесу + Postgres. Переживає сон і перезапуск сервера; якщо джерело впало, віддає останнє збережене значення |
| `LOG_LEVEL` | `INFO` | Рівень логів |
| `CORS_ORIGINS` | `*` | Дозволені домени фронтенду через кому |

## Деплой

Сервер: **https://flux-api-6s2b.onrender.com** (Render, Blueprint `render.yaml` у корені, Docker). Postgres — Supabase. Кожен коміт у `main` Render розгортає сам; міграції виконуються під час старту контейнера.

Як розгорнути заново:
1. Render → **New → Blueprint** → репозиторій `flux-app`, гілка `main`.
2. `DATABASE_URL` — Supabase → **Connect → Direct → Transaction pooler** (URI, порт **6543**, користувач `postgres.<id проєкту>`). Замінити `[YOUR-PASSWORD]` на пароль БД разом із дужками. Direct connection (порт 5432) не підходить: він лише IPv6, а Render free — IPv4.
3. Решта секретів необов'язкові: без `ANTHROPIC_API_KEY` скан працює в mock-режимі, без `TELEGRAM_*` алерти лише в логах, без `OTEL_*` трейсинг вимкнено.
4. Перевірка: `GET /health/ready` → `"database": "ok"`.

Telegram-алерти: `TELEGRAM_BOT_TOKEN` (від @BotFather) і `TELEGRAM_CHAT_ID` (ID групи з `https://api.telegram.org/bot<токен>/getUpdates`, з мінусом; бот має бути в групі). Перевірка: `TELEGRAM_TEST_ALERT=true` → один алерт під час старту, потім змінну прибрати.

Типові збої:
- `InvalidPasswordError: password authentication failed` — у `DATABASE_URL` немає пароля або він не той (скинути в Supabase → Database → Settings).
- Таймаут підключення — узято Direct connection замість Transaction pooler.

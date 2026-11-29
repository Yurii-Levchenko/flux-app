# api/ — бекенд Flux (Python + FastAPI)

Контракт для застосунку з прикладами — [CONTRACT.md](CONTRACT.md). Інтерактивно — http://127.0.0.1:8000/docs. План розвитку — [../docs/backend_plan.md](../docs/backend_plan.md).

## Запуск локально

```bash
cd api
python -m venv .venv
# Windows: .venv\Scripts\activate    Mac: source .venv/bin/activate
pip install -r requirements-dev.txt
cp ../.env.example ../.env          # без ANTHROPIC_API_KEY працює тестовий режим скану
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

## Архітектура

Шари залежать лише «вниз», а зовнішні сервіси підключаються через інтерфейси (протоколи). Детально — [../docs/backend_architecture.md](../docs/backend_architecture.md).

```
app/
  main.py            create_app(): middleware, обробник помилок, роути; контейнер створюється в lifespan
  container.py       composition root: єдине місце, що знає конкретні реалізації (Claude, TCGdex, mock)
  api/
    deps.py          DI: сесія БД, користувач (X-User-Id), сервіси з контейнера
    routes/          тонкі ендпоінти: валідація входу → виклик сервісу → відповідь
  services/          сценарії: ScanService, PortfolioService, ціни, каталог
    ports.py         інтерфейси: CardRecognizer, CardCatalog, PriceProvider
  domain/            чиста логіка без IO: порада щодо грейду, оцінка портфеля
  integrations/      адаптери: Claude, TCGdex, mock-режим
  repositories/      доступ до БД: UserRepository, PortfolioRepository, ScanLogRepository
  db/                моделі SQLAlchemy, сесія
  schemas/           контракт API (Pydantic)
  core/              налаштування, помилки, кеш, логування, middleware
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
| `ANTHROPIC_API_KEY` | — | Ключ Claude API; без нього `/scan` у тестовому режимі |
| `CLAUDE_MODEL` | `claude-opus-5-5` | Модель для розпізнавання |
| `CLAUDE_INPUT_PRICE_PER_MTOK`, `CLAUDE_OUTPUT_PRICE_PER_MTOK` | — | Ціни моделі за 1M токенів, USD — для вартості скану |
| `MOCK_MODE` | `false` | Тестовий режим `/scan` |
| `FREE_SCANS_PER_MONTH` | `0` | Ліміт справжніх сканів на користувача на місяць; 0 — без ліміту |
| `DATABASE_URL` | SQLite `api/flux.db` | `postgresql://…` автоматично перетворюється на драйвер asyncpg |
| `PRICE_CACHE_TTL_SECONDS` | `86400` | Скільки тримати ціни в кеші |
| `LOG_LEVEL` | `INFO` | Рівень логів |
| `CORS_ORIGINS` | `*` | Дозволені домени фронтенду через кому |

## Деплой

`render.yaml` у корені — опис сервісу для Render (Docker). Секрети (`DATABASE_URL`, `ANTHROPIC_API_KEY`) вводяться в панелі Render. Postgres — Supabase.

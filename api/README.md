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
ruff check .            # лінтер
ruff format .           # форматування (у CI: ruff format --check .)
mypy                    # типи
pytest                  # тести на SQLite; на Postgres: TEST_DATABASE_URL=postgresql+asyncpg://…
```

## Структура

```
app/
  main.py            створення застосунку, middleware (request_id, логи), обробник помилок
  core/              налаштування (pydantic-settings), логування
  api/deps.py        залежності: сесія БД, поточний користувач (X-User-Id)
  api/routes/        ендпоінти: health, scan, prices, grading, portfolio
  schemas/           контракт API (Pydantic)
  db/                моделі SQLAlchemy, сесія
  repositories/      запити до БД
  services/          бізнес-логіка і зовнішні API (Claude, TCGdex)
  scripts/           службові скрипти
alembic/             міграції схеми БД
tests/               pytest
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

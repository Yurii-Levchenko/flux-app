# Flux App — Mintbinder MVP

Genesis Warsaw IT School 5.0, Final Project, команда **Flux**. Захист — 07.12.2026.

**Mintbinder** — AI-сканер колекційних карток. Сфотографував картку → застосунок впізнає її, показує ціну, підказує, чи варто віддавати в грейдинг (PSA), і додає в портфель з вартістю колекції. Старт — Pokémon TCG, далі спортивні картки.

Дослідження ринку, конкуренти, юніт-економіка й пітч — у базі знань: https://github.com/Yurii-Levchenko/flux-knowledge-base

## Стан на 02.12.2026

| Частина | Стан |
|---|---|
| **Бекенд** (`api/`) | ✅ Працює на сервері: **https://flux-api-6s2b.onrender.com** (перевірка — [`/health/ready`](https://flux-api-6s2b.onrender.com/health/ready)) |
| Вхід | ✅ Без реєстрації: застосунок генерує ID пристрою (`X-Device-Id`), до нього прив'язаний портфель. ✅ Реєстрація і вхід через email (Supabase Auth), колекція з пристрою переходить в акаунт; екран профілю з експортом даних і видаленням акаунта. Google і Apple — пізніше |
| Портфель | ✅ Додати / список / видалити, загальна вартість колекції |
| База даних | ✅ Postgres у Supabase, міграції Alembic, RLS |
| Скан картки | ⏳ Mock-режим: завжди повертає Charizard. Справжнє розпізнавання (Claude Vision) вмикається ключем `ANTHROPIC_API_KEY` |
| Ціни | ✅ TCGdex (ціни TCGplayer і Cardmarket для карток без грейду). PSA 9 / 10 — PokemonPriceTracker (продажі eBay), потрібен ключ `POKEMONPRICETRACKER_API_KEY` |
| Інші ігри й спорт | ✅ One Piece, Magic, Yu-Gi-Oh!, Lorcana — JustTCG (`JUSTTCG_API_KEY`, ціни raw); спортивні картки — CardSight AI (`CARDSIGHT_API_KEY`, raw і PSA 9/10). ADR-0014 |
| Моніторинг | ✅ Health-ендпоінти, JSON-логи, метрики Prometheus, трейсинг OpenTelemetry, алерти в Telegram |
| Соцфункції | ✅ Публічний профіль (@нік), друзі (запити, прийняти, пошук), вішліст і теги карток («шукаю», «продаю», «обміняю»…) |
| Івенти | ✅ Як у Luma: стрічка за днями, карта з мітками, пошук, фільтри за категорією й містом, списки за містами, створення й редагування, RSVP, запрошення друзів, видимість (усім / друзям / за запрошенням) |
| **Застосунок** (`app/`) | ⏳ Expo + TypeScript, у роботі |

Безкоштовний Render засинає після ~15 хв без запитів, тож перший запит після паузи йде до хвилини. Перед демо відкрий `/health/ready` за кілька хвилин.

## Як це працює

```mermaid
flowchart LR
    APP[Застосунок Expo] -- "запити + X-Device-Id" --> API[flux-api, FastAPI на Render]
    APP -. "вхід в акаунт (пізніше)" .-> AUTH[Supabase Auth]
    API -. "перевірка токена (JWKS)" .-> AUTH
    API --> DB[(Postgres у Supabase)]
    API -- "розпізнавання фото" --> CLAUDE[Claude Vision]
    API -- "каталог і ціни" --> TCGDEX[TCGdex]
    API -- "ціни PSA 9/10" --> PPT[PokemonPriceTracker]
    API -- "One Piece, Magic, Yu-Gi-Oh!, Lorcana" --> JT[JustTCG]
    API -- "спортивні картки" --> CS[CardSight AI]
    API -- "помилки" --> TG[Telegram-алерти]
```

Застосунок при першому запуску генерує ID пристрою (UUID) і надсилає його в заголовку `X-Device-Id` з кожним запитом — реєстрація не потрібна. Бекенд розпізнає картку, бере ціну і зберігає портфель для цього ID. Якщо користувач увійшов в акаунт Supabase, замість ID пристрою діє токен. Детально — [`system-design/system-design.md`](system-design/system-design.md).

## Структура

| Шлях | Що там |
|---|---|
| [`api/`](api/README.md) | Бекенд: Python 3.12 + FastAPI, SQLAlchemy, Alembic. Запуск, тести, деплой — в [`api/README.md`](api/README.md) |
| [`api/CONTRACT.md`](api/CONTRACT.md) | **Контракт API для застосунку:** ендпоінти, приклади, коди помилок, налаштування Supabase |
| [`app/`](app/README.md) | Мобільний застосунок: Expo (React Native) + TypeScript |
| [`system-design/`](system-design/README.md) | System design (вимоги, потоки, схема БД, транзакції, CAP, навантаження) і 13 ADR — записів про архітектурні рішення |
| [`docs/`](docs) | [План бекенду](docs/backend_plan.md), [архітектура коду](docs/backend_architecture.md), [безпека (OWASP Top 10:2025)](docs/security.md) |
| [`ops/`](ops) | Prometheus, Alertmanager, Grafana для локального моніторингу |
| `render.yaml` | Опис сервісу для Render (Blueprint) |
| `docker-compose.yml` | API + Postgres локально, як на сервері; профіль `observability` додає моніторинг |
| `.github/` | CI: лінтер, типи, тести на SQLite і Postgres, аудит залежностей, збірка Docker. Dependabot |

## Швидкий старт

**Застосунку:** базова адреса API і налаштування Supabase — у [`api/CONTRACT.md`](api/CONTRACT.md).

**Бекенд локально** (детально — [`api/README.md`](api/README.md)):

```bash
cd api
python -m venv .venv
# Windows: .venv\Scripts\activate    Mac: source .venv/bin/activate
pip install --require-hashes -r requirements-dev.txt
cp ../.env.example ../.env    # AUTH_MODE=dev; без ANTHROPIC_API_KEY скан у mock-режимі; Supabase не потрібен
alembic upgrade head
uvicorn app.main:app --reload # → http://127.0.0.1:8000/docs
```

Локально вхід не потрібен: користувача передаєш заголовком `X-User-Id`. На сервері цей режим заборонений.

## Правила

1. **Ключі й паролі — лише в `.env`** (не комітимо) або в змінних Render. Список змінних — у [`.env.example`](.env.example). Публічні значення (адреса Supabase, publishable key) можна тримати в коді.
2. **Гілка на задачу:** `<нік>/<тема>`. У `main` напряму не пушимо, зміни йдуть через Pull Request. Автор зливає PR сам, коли CI зелений.
3. **Кожен коміт у `main` Render розгортає автоматично.** Не зливай те, що не пройшло CI.
4. **Змінюєш відповіді API** — онови `api/CONTRACT.md` і попередь розробника застосунку.
5. **Вайбкодинг вітається:** нова фіча — окрема гілка й окремий PR, не ламай чужі екрани.
6. **Перед комітом:** `git diff --staged`. Без секретів і особистих даних.

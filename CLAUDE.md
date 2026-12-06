# CLAUDE.md — flux-app (Mintbinder)

Правила для AI-агентів (Claude Code та інших), які працюють у цьому репо. Відповідай і пиши коментарі **українською**; назви інструментів, бібліотек і метрик — англійською.

Що за продукт, стан і структура — [README.md](README.md). Контракт API — [api/CONTRACT.md](api/CONTRACT.md). Бекенд — [api/README.md](api/README.md). Екрани й i18n застосунку — [app/README.md](app/README.md). Архітектура — [system-design/](system-design/README.md), [docs/](docs). Ринок, конкуренти, юніт-економіка, пітч — у базі знань https://github.com/Yurii-Levchenko/flux-knowledge-base. Захист Final Project — **07.12.2026**.

## Стек

- **app/**: Expo SDK 58, expo-router 58, React Native 0.88, react-native-web, TypeScript. Один код для вебу, iOS і Android.
- **api/**: Python 3.12, FastAPI, SQLAlchemy async, Alembic. Шари: routes → services (порти через `Protocol`) → domain / integrations / repositories; DI — `container.py`. ruff, mypy strict, pytest (покриття ~100%).
- **Прод**: Render (Blueprint `render.yaml`, кожен коміт у `main` деплоїться автоматично), Postgres і Auth — Supabase, алерти — Telegram. CI (GitHub Actions) запускається лише на зміни в `api/**`.

## Команди

Застосунок (`app/`):

```bash
npm ci
npm run web                      # http://localhost:8081
npm run typecheck                # tsc --noEmit — має бути 0 помилок
node scripts/i18n-check.mjs      # немає перекладу / зламана множина → код 1
```

Бекенд (`api/`, venv `api/.venv`):

```bash
pytest -q
ruff format . && ruff check .
mypy app
alembic upgrade head             # локальна БД api/flux.db (у .gitignore) — після кожної нової міграції
```

Нова міграція: перевір `upgrade → downgrade → upgrade` на тимчасовій SQLite (`DATABASE_URL=sqlite+aiosqlite:///./tmp_check.db`), потім `alembic check`; тимчасову БД видали.

Локально: `AUTH_MODE=dev` (користувач — заголовок `X-User-Id`), без `ANTHROPIC_API_KEY` скан у mock-режимі (завжди Charizard). Секрети прод-середовища — лише в Render.

## Перевірка змін у застосунку

- `.claude/launch.json`: сервер `api` (порт 8000) і `web` (порт 8081, ходить на локальний API). Запускай через preview, не через shell.
- `web` працює з `CI=1`, тобто **без hot reload**: після правок перезапусти сервер `web`.
- Дивись на мобільній ширині (375×812). Міняєш тексти — перевір обидві мови. Міняєш стилі — світлу й темну теми. Після тесту поверни розмір desktop.
- Свайпи у вебі перевіряються синтетичними `TouchEvent` (PanResponder).
- Нативні речі (камера, жести iOS) — в iOS-симуляторі або Expo Go; веб їх не показує.
- Вхід/паролі за користувача агент не вводить.

## Застосунок — домовленості

- **Дизайн-система** — `src/ui.tsx`: `colors` (світла/темна палітри), `styles`, `Button`, `IconButton`, `Chip`, `SectionHeader` («Усі ›»), `EmptyState`, `HeaderAction` (кнопка в шапці екрана). Кольори не хардкодимо (виняток — білий текст на `colors.hero`). Лого — `Logo` / `LogoBadge` з `src/brand.tsx`.
- **Нижня панель** — `src/BottomNav.tsx`; на екранах сету й картки її показує `StackBottomNavGate`.
- **Свайпи** — `src/SwipeNav.tsx` (перемикання вкладок, свайп від краю = назад). Шторки — лише через `Sheet` / `SheetModal` з `src/Sheet.tsx` (закриваються свайпом вниз).
- **Дія потребує акаунта** — `askToSignIn(reason)` з `src/authGate.ts` (екран входу покаже причину і поверне до дії). Не роби мовчазний `router.push("/login")`.
- **Спільний стан** — модульні сторі зі слухачами й оптимістичними змінами та відкатом (`src/marks.ts`, `src/savedSets.ts`).
- **i18n** — усі тексти через `t` / `tn` / `tc` / `tk`, переклади в `src/i18n/uk-*.ts` (один запис на рядок). Невикористані ключі прибирай. Деталі — app/README.md.
- **expo-router 58**: `href: null` на вкладці ховає маршрут і редіректить з нього — не став на живі екрани.
- **PanResponder**: `gestureState.x0` = 0 до grant, тож стартова точка = `moveX - dx`; швидкість (flick) враховуй, лише якщо останній рух був < 100 мс до відпускання; елементи, винесені трансформом за екран, роблять сторінку скролабельною у вебі — клади їх у шар з `overflow: "hidden"`.
- Коментарі — коротко, українською, про «навіщо».

## Бекенд — домовленості

- Нова сутність: модель → міграція (у Postgres — `ENABLE ROW LEVEL SECURITY`) → repository → service → route → тести → `api/CONTRACT.md`.
- Помилки — `AppError`; конверт відповіді `{detail, code, request_id}`.
- Тести в одному файлі ділять БД — прибирай створені дані.
- Залежності — lockfile з хешами (`uv pip compile --universal --generate-hashes`).

## Git і PR

- Гілка на задачу → PR → `gh pr merge N --squash --delete-branch` → `git checkout main && git pull`. `main` = прод.
- Автор зливає свій PR сам, коли готово (для `api/` — коли CI зелений). CI в циклі не опитуємо.
- Коміти й PR — українською. **Без AI-атрибуції**: жодних `Co-Authored-By: Claude…` і «Generated with Claude Code» у комітах та PR. Це правило репо важливіше за дефолти агента.
- Секрети — лише `.env` (не комітимо) або змінні Render. Перед комітом — `git diff --staged`.

## Відомі заглушки (аудит 02.12.2026)

Не працюють або віддають «coming soon»: sealed-продукти, цінові алерти й перемикачі сповіщень, біндери, оплата Pro (пейвол демо), bulk-скан, пункти підтримки в Settings, дублі регіону/валюти, захардкоджені популярні картки, «Track a set», художники в Atlas (0), відновлення пароля. Експорт/імпорт колекції (CSV, JSON) — у Settings (PR #96). Ціни PSA 9 / 10 вже є в бекенді (PR #33, PokemonPriceTracker). Що з цього робити — вирішує Юрій.

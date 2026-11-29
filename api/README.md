# api/ — бекенд Flux (Python + FastAPI)

## Запуск локально
```bash
cd api
python -m venv .venv
# Windows: .venv\Scripts\activate    Mac: source .venv/bin/activate
pip install -r requirements.txt
cp ../.env.example ../.env          # заповни ключі; без ANTHROPIC_API_KEY працює тестовий режим
uvicorn app.main:app --reload
```
Відкрий http://127.0.0.1:8000/docs — там увесь контракт API і кнопка «Try it out».
Опис запитів і відповідей з прикладами — [CONTRACT.md](CONTRACT.md).

Тести: `pytest`

## Ендпоінти
| Метод | Шлях | Що робить |
|---|---|---|
| GET | `/health` | Перевірка, що сервер живий; показує, чи увімкнено тестовий режим |
| POST | `/scan` | Фото картки (поле `image`, multipart) → що прочитала модель + кандидати з каталогу TCGdex |
| GET | `/price/{card_id}` | Ціни raw з TCGplayer і Cardmarket (через TCGdex), кеш на добу. PSA 9/10 — ще не підключено |
| POST | `/grade-advice` | «Чи варто грейдити»: очікувана вартість після грейдингу проти продажу без грейду |
| GET | `/portfolio` | Колекція користувача: позиції, вартість, прибуток / збиток (заголовок `X-User-Id`) |
| POST | `/portfolio/items` | Додати картку в колекцію |
| GET / PATCH / DELETE | `/portfolio/items/{id}` | Переглянути, змінити, видалити позицію |

**Сценарій для застосунку:** `/scan` → користувач підтверджує картку з `candidates` → `/price/{id}` → `/grade-advice` → `/portfolio/items`.

## Тестовий режим (для розробки застосунку)
Якщо `MOCK_MODE=true` або немає `ANTHROPIC_API_KEY`, `/scan` завжди повертає Charizard з Base Set (`base1-4`) без виклику Claude. `/price/base1-4` при цьому віддає справжні ціни.

## Змінні оточення
| Змінна | За замовчуванням | Опис |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | Ключ Claude API |
| `CLAUDE_MODEL` | `claude-opus-5-5` | Модель для розпізнавання |
| `MOCK_MODE` | `false` | Тестовий режим `/scan` |
| `PRICE_CACHE_TTL_SECONDS` | `86400` | Скільки тримати ціни в кеші |
| `CORS_ORIGINS` | `*` | Дозволені домени фронтенду через кому |
| `DATABASE_PATH` | `api/flux.db` | SQLite-файл портфелів |

## Що далі (TODO)
- Ціни PSA 9/10: JustTCG або PokemonPriceTracker.
- Спортивні картки: каталог і ціни (зараз `/scan` їх читає, але кандидатів не повертає).
- Supabase замість SQLite: портфелі переживуть редеплой; історія сканів, фото у Storage.
- Деплой: Railway або Render (є `Dockerfile`).

# Контракт API Flux (v0.4.0)

Для розробки застосунку. Інтерактивна версія з кнопкою «Try it out» — `/docs` (Swagger), машинна — `/openapi.json`. Якщо змінюєш відповіді бекенду, онови цей файл і попередь розробника застосунку.

- **Базова адреса локально:** `http://127.0.0.1:8000`. Публічна адреса з'явиться після деплою на Render.
- **Формат:** JSON, UTF-8. Гроші — числа в USD (Cardmarket — в EUR, поле `currency`). Дати — ISO 8601.
- **Помилки:** `{"detail": "текст українською"}`. Помилки валідації (422) — `{"detail": [ {...} ]}` у форматі FastAPI. Непередбачена помилка — `500` з `{"detail": "Внутрішня помилка сервера", "request_id": "…"}`.
- **`X-Request-ID`:** кожна відповідь має цей заголовок. Якщо щось зламалося, передай його розробнику бекенду — за ним знаходимо запит у логах. Можна надіслати свій `X-Request-ID` у запиті.
- **Користувач:** акаунтів поки немає. Застосунок при першому запуску генерує UUID, зберігає його на пристрої і передає в заголовку `X-User-Id` у **кожному** запиті: обов'язково для `/portfolio`, бажано для `/scan` (без нього не працює ліміт безкоштовних сканів).
- Приклади нижче зняті з реальних запитів 29.11.2026; ціни змінюються.

## Основний сценарій

1. `POST /scan` → фото → користувач обирає правильну картку з `candidates`.
2. `GET /price/{card_id}` → ціни.
3. `POST /grade-advice` → чи варто грейдити.
4. `POST /portfolio/items` → додати в колекцію; `GET /portfolio` → колекція і її вартість.

---

## GET /health

Перевірка, що сервер живий.

```bash
curl http://127.0.0.1:8000/health
```
```json
{"status": "ok", "mock_mode": true, "database": "ok"}
```
`mock_mode: true` — `/scan` повертає тестову картку (немає ключа Claude або `MOCK_MODE=true`).

## POST /scan

Фото картки → що прочитала модель + кандидати з каталогу.

- Тіло: `multipart/form-data`, поле `image` (JPEG, PNG, WebP, GIF), до 8 МБ.
- Заголовок `X-User-Id` — бажано; обов'язково, якщо на сервері увімкнено ліміт безкоштовних сканів.

```bash
curl -X POST http://127.0.0.1:8000/scan -H "X-User-Id: 3f8a2c1e-demo-device" -F "image=@card.jpg;type=image/jpeg"
```
```json
{
  "reading": {
    "category": "pokemon",
    "name": "Charizard",
    "set_name": "Base Set",
    "number": "4/102",
    "language": "en",
    "year": 1999,
    "variant": "holo",
    "is_graded": false,
    "grade_company": null,
    "grade": null,
    "confidence": 0.93
  },
  "candidates": [
    {
      "id": "base1-4",
      "name": "Charizard",
      "number": "4",
      "set_name": "Base Set",
      "image": "https://assets.tcgdex.net/en/base/base1/4/high.webp"
    }
  ],
  "mock": true,
  "scans_left": null
}
```
- `scans_left` — скільки безкоштовних сканів лишилося цього місяця; `null` — ліміту немає. Коли 0 — показуємо пейвол.
- `category`: `pokemon` | `sports` | `other`. Для спортивних карток `candidates` поки порожній (каталогу спорту ще немає).
- `confidence` < 0,6 — варто попросити користувача підтвердити картку або перезняти фото.
- `candidates` може бути порожнім, якщо каталог недоступний: показуємо те, що прочитала модель.

| Код | Коли |
|---|---|
| 400 | порожній файл; або немає `X-User-Id`, коли діє ліміт |
| 413 | фото більше за 8 МБ |
| 415 | непідтримуваний формат |
| 422 | модель не змогла прочитати картку |
| 429 | безкоштовні скани на місяць закінчилися (текст пропонує PRO) або забагато запитів до моделі |
| 502 / 503 | сервіс розпізнавання недоступний |

## GET /price/{card_id}

Ціни картки без грейду. Кеш на добу.

```bash
curl http://127.0.0.1:8000/price/base1-4
```
```json
{
  "card_id": "base1-4",
  "name": "Charizard",
  "set_name": "Base Set",
  "image": "https://assets.tcgdex.net/en/base/base1/4/high.webp",
  "raw": [
    {
      "source": "TCGplayer (via TCGdex)",
      "currency": "USD",
      "low": 522.47,
      "market": 1022.84,
      "high": 3499.1,
      "updated": "2026-11-29T05:47:42.617Z",
      "variant": "holofoil"
    },
    {
      "source": "Cardmarket (via TCGdex)",
      "currency": "EUR",
      "low": 49.99,
      "market": 400.13,
      "high": null,
      "updated": "2026-11-29T05:47:42.484Z",
      "variant": "normal"
    }
  ],
  "graded": null,
  "notes": ["Ціни грейдованих карток (PSA 9/10) ще не підключені — TODO: JustTCG / PokemonPriceTracker."]
}
```
- На екрані показуємо `market` і джерело (`source`) — «чесна ціна з джерелом».
- `graded` поки завжди `null`.

| Код | Коли |
|---|---|
| 404 | картки немає в каталозі |
| 502 | джерело цін недоступне |

## POST /grade-advice

«Чи варто грейдити»: очікувана вартість після грейдингу проти продажу без грейду.

```bash
curl -X POST http://127.0.0.1:8000/grade-advice -H "Content-Type: application/json" \
  -d '{"raw_price":100,"psa9_price":200,"psa10_price":600,"p10":0.3,"p9":0.5,"grading_fee":25}'
```
```json
{
  "expected_value_graded": 300.0,
  "expected_profit": 175.0,
  "roi": 1.4,
  "recommendation": "grade",
  "explanation": "Грейдинг, імовірно, окупиться. Очікувана вартість після грейдингу $300.00 (PSA 10 з імовірністю 30%, PSA 9 — 50%), витрати $25.00, без грейду $100.00."
}
```
- Вхід: `raw_price`, `psa9_price`, `psa10_price` > 0; `p10`, `p9` від 0 до 1 і разом ≤ 1; `grading_fee` ≥ 0; необов'язково `shipping_and_other` (доставка, страховка).
- `recommendation`: `grade` (прибуток > 20% від ціни raw) | `borderline` | `dont_grade` (у мінус).
- Поки ціни PSA 9/10 не підключені, застосунок бере їх від користувача.

| Код | Коли |
|---|---|
| 422 | невалідні дані, напр. `p10 + p9 > 1` |

---

## Портфель

Усі запити — із заголовком `X-User-Id` (8–64 символи). Без нього — 422. Користувач бачить і змінює лише свої позиції; чужа позиція — 404.

Позиція (`PortfolioItem`):

| Поле | Тип | Опис |
|---|---|---|
| `id` | int | ID позиції в портфелі |
| `card_id` | string | ID картки з каталогу (з `/scan` → `candidates[].id`) |
| `name`, `set_name`, `image` | string | з каталогу, заповнюються автоматично |
| `quantity` | int | кількість, 1–10 000 |
| `purchase_price` | float \| null | ціна купівлі за 1 шт., USD; округлюється до центів |
| `condition` | `raw` \| `graded` | у слабі чи ні |
| `grade_company`, `grade` | string \| null | напр. `PSA`, `9` |
| `variant` | string \| null | варіант ціни TCGplayer (`holofoil`, `normal`, `reverseHolofoil`…). `null` — обираємо автоматично |
| `added_at` | string | коли додано, UTC |
| `unit_value` | float \| null | поточна ціна за 1 шт., USD; `null` — ціни немає |
| `total_value` | float \| null | `unit_value × quantity` |
| `pnl` | float \| null | прибуток / збиток: `total_value − purchase_price × quantity`; `null`, якщо не відома ціна купівлі |
| `price_source`, `price_updated` | string \| null | звідки ціна і коли оновлена |

Правила оцінки: беремо ціну `market` у USD з TCGplayer; Cardmarket (EUR) у вартість не входить, валюти не змішуємо. Грейдовані картки поки оцінюються за ціною raw — про це буде повідомлення в `notes`.

### POST /portfolio/items — додати картку

```bash
curl -X POST http://127.0.0.1:8000/portfolio/items \
  -H "Content-Type: application/json" -H "X-User-Id: 3f8a2c1e-demo-device" \
  -d '{"card_id":"base1-4","quantity":1,"purchase_price":850,"condition":"raw"}'
```
Відповідь `201`:
```json
{
  "id": 1,
  "card_id": "base1-4",
  "name": "Charizard",
  "set_name": "Base Set",
  "image": "https://assets.tcgdex.net/en/base/base1/4/high.webp",
  "quantity": 1,
  "purchase_price": 850.0,
  "condition": "raw",
  "grade_company": null,
  "grade": null,
  "variant": null,
  "added_at": "2026-11-29T18:32:09+00:00",
  "unit_value": 1022.84,
  "total_value": 1022.84,
  "pnl": 172.84,
  "price_source": "TCGplayer (via TCGdex)",
  "price_updated": "2026-11-29T05:47:42.617Z"
}
```
Обов'язкове лише `card_id`; решта має значення за замовчуванням (`quantity: 1`, `condition: "raw"`).

| Код | Коли |
|---|---|
| 404 | картки немає в каталозі |
| 422 | невалідні дані або немає `X-User-Id` |
| 502 | каталог недоступний |

### GET /portfolio — колекція і її вартість

```bash
curl http://127.0.0.1:8000/portfolio -H "X-User-Id: 3f8a2c1e-demo-device"
```
```json
{
  "items": [
    {
      "id": 2,
      "card_id": "base1-2",
      "name": "Blastoise",
      "set_name": "Base Set",
      "image": "https://assets.tcgdex.net/en/base/base1/2/high.webp",
      "quantity": 2,
      "purchase_price": null,
      "condition": "raw",
      "grade_company": null,
      "grade": null,
      "variant": null,
      "added_at": "2026-11-29T18:32:09+00:00",
      "unit_value": 232.43,
      "total_value": 464.86,
      "pnl": null,
      "price_source": "TCGplayer (via TCGdex)",
      "price_updated": "2026-11-28T22:24:06.139Z"
    },
    {
      "id": 1,
      "card_id": "base1-4",
      "name": "Charizard",
      "...": "..."
    }
  ],
  "total_value": 1487.7,
  "total_cost": 850.0,
  "pnl": 172.84,
  "currency": "USD",
  "cards_count": 3,
  "unpriced_items": 0,
  "notes": []
}
```
- Позиції — від нових до старих.
- `total_value` — сума по позиціях, де є ціна; `unpriced_items` — скільки позицій без ціни.
- `total_cost` і `pnl` рахуються лише по позиціях, де вказано `purchase_price`; якщо таких немає — `null`.
- Якщо джерело цін недоступне, список однаково повертається, просто з `unit_value: null`.

### GET /portfolio/items/{id} — одна позиція

Відповідь — `PortfolioItem`, як у POST. `404`, якщо позиції немає або вона чужа.

### PATCH /portfolio/items/{id} — змінити позицію

Передавай лише поля, які змінюються: `quantity`, `purchase_price`, `condition`, `grade_company`, `grade`, `variant`. Щоб очистити поле, передай `null`.

```bash
curl -X PATCH http://127.0.0.1:8000/portfolio/items/2 \
  -H "Content-Type: application/json" -H "X-User-Id: 3f8a2c1e-demo-device" \
  -d '{"quantity":3}'
```
Відповідь `200` — оновлений `PortfolioItem` (тут `quantity: 3`, `total_value: 697.29`).

### DELETE /portfolio/items/{id} — видалити позицію

```bash
curl -X DELETE http://127.0.0.1:8000/portfolio/items/2 -H "X-User-Id: 3f8a2c1e-demo-device"
```
Відповідь `204` без тіла. `404`, якщо позиції немає або вона чужа.

---

## Обмеження MVP

- Дані зберігаються в Postgres на сервері (локально — SQLite). Якщо сервер запущено без `DATABASE_URL`, використовується SQLite у контейнері, і дані зникають після редеплою.
- `X-User-Id` — не авторизація: хто знає ID, той бачить портфель. Для MVP прийнятно, бо там немає особистих даних.
- Ціни PSA 9/10 і каталог спортивних карток ще не підключені.

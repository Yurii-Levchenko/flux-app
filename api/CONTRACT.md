# Контракт API Flux (v0.8.0)

Для розробки застосунку. Інтерактивна версія з кнопкою «Try it out» — `/docs` (Swagger), машинна — `/openapi.json`. Якщо змінюєш відповіді бекенду, онови цей файл і попередь розробника застосунку.

- **Базова адреса (сервер):** `https://flux-api-6s2b.onrender.com`. Безкоштовний Render засинає після ~15 хв без запитів: перший запит після паузи йде до хвилини, тож у застосунку тайм-аут ≥ 60 с і індикатор завантаження. Швидка перевірка: `GET /health/ready`.
- **Базова адреса локально:** `http://127.0.0.1:8000`.
- **Swagger** (`/docs`) є лише локально, на сервері його вимкнено.
- **Формат:** JSON, UTF-8. Гроші — числа в USD (Cardmarket — в EUR, поле `currency`). Дати — ISO 8601.
- **Помилки** — завжди один формат:
  ```json
  {"detail": "текст для людини", "code": "машинний_код", "request_id": "a1b2c3d4e5f6"}
  ```
  `detail` показуємо користувачу; логіку застосунку будуємо на `code`:

  | `code` | Статус | Що робити в застосунку |
  |---|---|---|
  | `unauthorized` | 401 | оновити сесію Supabase і повторити; не вийшло — на екран входу |
  | `free_scan_limit` | 429 | показати пейвол PRO |
  | `rate_limited` | 429 | почекати `Retry-After` секунд |
  | `validation_error` | 422 | `detail` — список полів `{loc, msg, type}` |
  | `prices_unavailable` | 422 | `/grade-advice` не зміг сам узяти ціни: попросити користувача ввести їх вручну (`detail` каже які) |
  | `not_found` | 404 | картки чи позиції немає |
  | `source_not_configured` | 503 | категорія (One Piece, Magic, Yu-Gi-Oh!, Lorcana, спорт) недоступна: на сервері немає ключа джерела. Показати `detail`, без кнопки «Повторити» |
  | `unsupported_media_type`, `payload_too_large` | 415, 413 | попросити інше фото |
  | `upstream_error`, `service_unavailable`, `database_unavailable` | 502, 503 | тимчасово: повторити пізніше (є `Retry-After`) |
  | `conflict` | 409 | оновити дані й повторити |
  | `internal_error` | 500 | показати загальну помилку, `request_id` — у звіт |
- **`X-Request-ID`:** кожна відповідь має цей заголовок. Якщо щось зламалося, передай його розробнику бекенду — за ним знаходимо запит у логах. Можна надіслати свій `X-Request-ID` у запиті.
- **Користувач:** див. розділ «Автентифікація» нижче. Коротко: без реєстрації — заголовок `X-Device-Id: <UUID пристрою>` у кожному запиті; з акаунтом — `Authorization: Bearer <access token Supabase>`; локально (`AUTH_MODE=dev`) можна ще `X-User-Id`.
- Приклади нижче зняті з реальних запитів 29.11.2026; ціни змінюються.

## Автентифікація

### Без реєстрації: `X-Device-Id` (основний спосіб для MVP)

Портфель прив'язаний до `device_id`, який генерує застосунок:

1. При першому запуску згенеруй UUID (`Crypto.randomUUID()` з `expo-crypto`) і збережи на пристрої (`expo-secure-store` або `AsyncStorage`). Далі завжди використовуй той самий.
2. Додавай до кожного запиту заголовок `X-Device-Id: 3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b`.
3. Формат — UUID (36 символів). Інший формат → `401`. Регістр не має значення.

Видалив застосунок або втратив `device_id` — портфель недоступний (немає акаунта, до якого його прив'язати). Якщо разом із `X-Device-Id` передано токен Supabase, діє токен.

### З акаунтом: Supabase Auth

Вхід робить застосунок через **Supabase Auth** (`@supabase/supabase-js` у Expo), бекенд лише перевіряє токен.

Налаштування клієнта Supabase у застосунку (обидва значення публічні, їх можна тримати в конфігу застосунку):

| Змінна | Значення |
|---|---|
| `SUPABASE_URL` | `https://ahpuzmqmkfthwzfixodj.supabase.co` |
| publishable key | `sb_publishable_0swG699gUrAmfka9FnF1ww_JSgGjy9S` |

Секретних ключів Supabase (`service_role`, пароль БД) у застосунку бути не повинно.
Увімкнено вхід через email і пароль (`signUp` / `signInWithPassword`) та анонімний вхід; Google і Apple — ще ні.
Якщо в Supabase увімкнено підтвердження email, `signUp` повертає користувача без сесії — застосунок просить перевірити пошту.

1. **Анонімний вхід Supabase** (альтернатива `X-Device-Id`, якщо згодом знадобиться прив'язка до акаунта): `supabase.auth.signInAnonymously()`.
2. **Вхід / прив'язка акаунта:** `supabase.auth.signInWithOAuth({ provider: 'google' | 'apple' })` або `linkIdentity` для анонімного користувача — ID і дані зберігаються.
3. **Кожен запит до API:** `Authorization: Bearer ${session.access_token}`. Supabase-клієнт сам оновлює токен; бери актуальний із `supabase.auth.getSession()`.

| Ситуація | Відповідь |
|---|---|
| Немає ні `X-Device-Id`, ні токена на ендпоінті, що їх вимагає (`/portfolio…`, `/me…`) | `401`, `WWW-Authenticate: Bearer`, `{"detail": "Потрібна автентифікація"}` |
| Токен прострочений або недійсний | `401` — онови сесію (`supabase.auth.refreshSession()`) і повтори запит |
| Сервіс входу тимчасово недоступний | `503` |
| Забагато запитів | `429` + заголовок `Retry-After` (секунди) |

- `/scan`, `/price`, `/grade-advice`, `/health` працюють і без входу; з токеном `/scan` рахує ліміт безкоштовних сканів і пише історію.
- **Локальна розробка** (`AUTH_MODE=dev`): замість токена — заголовок `X-User-Id` (8–64 символи: латиниця, цифри, `-`, `_`). На сервері він ігнорується.

## Основний сценарій

1. `POST /scan` → фото → користувач обирає правильну картку з `candidates`.
2. `GET /price/{card_id}` → ціни.
3. `POST /grade-advice` → чи варто грейдити.
4. `POST /portfolio` → додати в колекцію; `GET /portfolio` → колекція і її загальна вартість; `DELETE /portfolio/{item_id}` → прибрати.

## Каталог за категоріями

Категорії: `pokemon` (TCGdex), `onepiece`, `magic`, `yugioh`, `lorcana` (JustTCG), `sports` (CardSight AI). Рішення й ліміти — ADR-0014. Застосунок поки бере Pokémon-сети напряму з TCGdex; решта категорій — лише через ці ендпоінти. Відповіді кешуються щонайменше на добу.

Помилки однакові для всіх ендпоінтів каталогу: `422` — невідома категорія; `503 source_not_configured` — немає ключа джерела; `502 upstream_error` — джерело недоступне або вичерпано ліміт (показати «Повторити»); `404` — сету чи картки немає.

### GET /sets?category=…

```bash
curl "http://127.0.0.1:8000/sets?category=onepiece"
```
```json
{
  "category": "onepiece",
  "source": "JustTCG",
  "sets": [
    {"id": "op01-romance-dawn-one-piece-card-game", "name": "OP01: Romance Dawn", "category": "onepiece", "series": null, "release_date": "2022-12-02", "year": "2022", "card_count": 161, "logo": null, "code": "OP01"}
  ]
}
```
- Нові сети першими.
- `logo` — обкладинка плитки або `null`:
  - Pokémon — логотип сету (TCGdex);
  - Magic — іконка сету, SVG зі Scryfall (чорна, у застосунку фарбуємо в колір тексту);
  - спорт — фото першої картки сету, яке справді є в CardSight (`/images/sports/{card_id}`, **відносний шлях**), інакше `null`. Рахуємо у фоні: перший запит списку повертається без обкладинок, вони з'являються в наступних. Перевірка — перша сторінка сету (1 запит CardSight на сет), результат кешуємо на 30 днів. Застосунок ставить сети з обкладинкою першими;
  - One Piece, Yu-Gi-Oh!, Lorcana — `null`: зображень сетів у джерелах немає. Плитка показує `code`.
- `code` — завжди є: короткий код для плитки без обкладинки, великим текстом, як у Pokémon (MEP, MEE). Код з назви (`OP01`, `EB05`, `OP14-EB04`), інакше ініціали (`Adventure on Kami's Island` → `AKI`); для спорту — назва лінійки без виробника (`Panini Prizm WNBA` → `PRIZM WNBA`).
- Для `sports` «сет» — реліз (напр. `Panini Prizm Draft Picks`, `year: "2023"`), `series` — вид спорту (`Baseball`, `Basketball`, `Football`, `Hockey`, `Soccer`). Показуємо релізи за останні два роки.

### GET /sets/{set_id}/cards?category=…&offset=0

```json
{
  "category": "onepiece",
  "source": "JustTCG",
  "set_id": "op01-romance-dawn-one-piece-card-game",
  "cards": [
    {"id": "8fa6bdbf-b92f-58ce-8702-6c07185c5345", "name": "Shanks (Parallel) (Manga) (Alternate Art)", "category": "onepiece", "number": "OP01-120", "set_id": "op01-romance-dawn-one-piece-card-game", "set_name": "OP01: Romance Dawn", "rarity": "Secret Rare", "image": null, "price": 3998.74}
  ],
  "offset": 0,
  "next_offset": 20
}
```
- Сторінками: наступна — з `offset=next_offset`; `next_offset: null` — остання. Сторінка може бути коротшою за ліміт (запечатані товари відкидаємо).
- `price` — ринкова ціна raw у USD, якщо джерело дає її в списку (JustTCG — так; спорт — `null`, ціна на екрані картки).
- `image`: у JustTCG зображень немає (`null`). Для спорту — шлях `/images/sports/{card_id}`: **відносний, клеїмо до адреси API**.
- `rarity` для спорту — підсет релізу (`Base Set`, `Autographs`…).

### GET /images/sports/{card_id}

JPEG спортивної картки (CardSight AI) через наш бекенд — ключ джерела в застосунок не потрапляє. `Cache-Control: public, max-age=86400`. `Cross-Origin-Resource-Policy: cross-origin` — веб-застосунок на іншому сайті може показати фото; решта відповідей API — `same-site`. `404` — зображення немає, `503 source_not_configured` — немає ключа.

---

## GET /health/live, GET /health/ready

- `/health/live` — процес живий: `{"status": "ok", "version": "0.6.0"}`.
- `/health/ready` (і `/health`) — готовий приймати трафік, БД відповідає:

```bash
curl http://127.0.0.1:8000/health/ready
```
```json
{"status": "ok", "version": "0.6.0", "mock_mode": true, "database": "ok"}
```
Якщо БД недоступна — `503` з `{"status": "unavailable", "database": "error", "code": "database_unavailable"}`.
`mock_mode: true` — `/scan` повертає тестову картку (немає ключа Claude або `MOCK_MODE=true`).

## POST /scan

Фото картки → що прочитала модель + кандидати з каталогу.

- Тіло: `multipart/form-data`, поле `image` (JPEG, PNG, WebP, GIF), до 8 МБ.
- Токен — бажано; обов'язково, якщо на сервері увімкнено ліміт безкоштовних сканів.
- Тип фото визначається за вмістом файлу, а не за `Content-Type`.

```bash
curl -X POST http://127.0.0.1:8000/scan -H "Authorization: Bearer $TOKEN" -F "image=@card.jpg;type=image/jpeg"
```
```json
{
  "reading": {
    "category": "pokemon",
    "name": "Charizard",
    "name_en": null,
    "set_name": "Base Set",
    "set_code": null,
    "number": "4/102",
    "hp": 120,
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
      "category": "pokemon",
      "lang": "en",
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
- `reading.category`: `pokemon` | `onepiece` | `magic` | `yugioh` | `lorcana` | `sports` | `other` — що за картка на фото. Від неї залежить, де шукаємо кандидатів: Pokémon — TCGdex, ігри — JustTCG, спорт — CardSight AI; `other` або категорія, для якої на сервері немає ключа джерела, — `candidates` порожній.
- `candidates[].category` — з якого каталогу картка: передавай її в `GET /price/{card_id}?category=…` і `POST /portfolio`. `image` у спортивних карток — відносний шлях `/images/sports/{id}` (або `null`, якщо фото в CardSight немає).
- Ігри (JustTCG): пошук `q` = назва (`name_en`, якщо є) + номер у форматі гри (`OP01-120`, `LOB-EN001`; у Magic і Lorcana — номер у сеті без «/274» і нулів спереду). Не знайшли — лише назва. Вище — той самий номер, сет з фото, точна назва без «(Parallel)». До 5 кандидатів, без номера — до 10. Ціни приходять разом з пошуком, тож `/price` для цих карток не витрачає ще один запит.
- Спорт (CardSight AI): пошук за ім'ям гравця + номером (`#271` → `271`), інакше лише за ім'ям. Вище — точне ім'я (не спільна картка кількох гравців), номер, рік, лінійка (`set_name` з фото), підсет Base Set. `set_name` кандидата — «2023 Panini Prizm Draft Picks, Base Set».
- Відповіді пошуку JustTCG і CardSight кешуються (ліміти безкоштовних ключів: 100 запитів на добу і 750 на місяць); повторний скан тієї ж картки джерело не чіпає.
- `confidence` < 0,6 — варто попросити користувача підтвердити картку або перезняти фото.
- `candidates` може бути порожнім, якщо каталог недоступний: показуємо те, що прочитала модель.
- Порядок `candidates`: якщо модель прочитала сет, спершу картки з такою назвою в цьому сеті (картка з прочитаним номером — перша), до 40 штук — номер часто не видно, а в сеті може бути кілька десятків однакових назв (у 30th Celebration — 34 Pikachu). Сет не знайшовся — пошук по всьому каталогу: назва + номер (до 5 карток), інакше назва + `hp`, інакше лише назва (до 15); новіші сети вище.
- Японські картки (`language` = `ja` або японські літери в `name`): `name` — як надруковано, `name_en` — англійська назва від моделі, `set_code` — код сету внизу ліворуч. Шукаємо в японському каталозі TCGdex (`/v2/ja`): спершу сет за `set_code` (SV3, SV9…), далі за назвою; такі кандидати мають `"lang": "ja"` — застосунок відкриває їх як японську картку. Не знайшли — англійські картки за `name_en`.

| Код | Коли |
|---|---|
| 400 | порожній файл; або немає токена, коли діє ліміт |
| 413 | фото більше за 8 МБ |
| 415 | файл не є зображенням JPEG, PNG, WebP або GIF |
| 422 | модель не змогла прочитати картку |
| 429 | безкоштовні скани на місяць закінчилися (текст пропонує PRO), забагато сканів за хвилину (`Retry-After`) або перевантаження моделі |
| 502 / 503 | сервіс розпізнавання недоступний |

## GET /price/{card_id}

Ціни картки: без грейду (`raw`) і PSA 9 / PSA 10 (`graded`). Кеш на добу.

Параметр `category` (за замовчуванням `pokemon`) — з якого каталогу картка, див. «Каталог за категоріями». Для `onepiece`, `magic`, `yugioh`, `lorcana` ціни лише raw (JustTCG), `graded: null`; для `sports` — raw і PSA 9/10 з CardSight AI. Нові поля відповіді: `category`, `graded_source` (звідки PSA-ціни: `PokemonPriceTracker`, `CardSight AI` або `null`).

Японські Pokémon-картки (ID з японського TCGdex, напр. `SV3-065`): `"lang": "ja"`, у `raw` — Cardmarket (EUR) і орієнтовна ціна в USD за курсом `EUR_USD_RATE` (джерело `Cardmarket (via TCGdex), EUR→USD`), щоб картка рахувалась у вартості портфеля; `graded: null`. Такі картки можна додавати в портфель і вішліст, як англійські.

```bash
curl http://127.0.0.1:8000/price/base1-4
```
```json
{
  "card_id": "base1-4",
  "name": "Charizard",
  "number": "4",
  "set_name": "Base Set",
  "image": "https://assets.tcgdex.net/en/base/base1/4/high.webp",
  "image_source": null,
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
  "graded": {"PSA 9": 2560.0, "PSA 10": 7273.13},
  "trend": {"source": "Cardmarket (via TCGdex)", "currency": "EUR", "avg1": 199.95, "avg7": 326.5, "avg30": 381.24, "trend": 372.28, "updated": "2026-12-04T15:42:06.781Z"},
  "notes": [
    "PSA 9 / PSA 10: оцінка PokemonPriceTracker за проданими лотами eBay (і Fanatics), USD, оновлено 2026-12-03. Це не гарантована ціна продажу.",
    "Оцінка PSA 10 спирається на мало продажів — може бути неточною."
  ]
}
```
- На екрані показуємо `market` і джерело (`source`) — «чесна ціна з джерелом».
- `number` — номер картки в сеті, як надрукований (`4`, `OP01-120`), або `null`.
- `image` для One Piece — з optcgapi.com (за кодом картки, напр. `OP18-031`), для Magic — зі Scryfall (код сету + collector number); `image_source` — звідки фото (`optcgapi.com`, `Scryfall`), показуємо поруч із джерелом ціни. Не знайшли, а також Yu-Gi-Oh! і Lorcana — `image: null`, застосунок показує заглушку з назвою й номером. Фото не обрізаємо й не змінюємо (правила Scryfall). Pokémon-картка без фото в TCGdex (напр. увесь японський сет M2a) отримує фото того самого арту з іншого випуску чи іншої мови (правила збігу — у `GET /card-art`); `image_source` тоді `TCGdex (SV9 #033)` (у дужках — випуск, звідки фото; застосунок підписує «Фото того самого арту з SV9 #033, TCGdex»). Так само підставляється фото кандидатам скану.
- `graded` — ціни грейдованої картки, USD: ключі `"PSA 9"`, `"PSA 10"` (може бути лише один). Джерело — PokemonPriceTracker, оцінка за продажами eBay; оновлюється раз на добу, кеш на добу. Значення `graded` з прикладу — з тестового запиту 03.12.2026.
- `graded: null` — цін з грейдом немає. Причина — у `notes`: джерело не налаштоване (немає ключа), тимчасово недоступне (ліміт, збій) або для картки замало продажів. Відповідь однаково `200`, raw-ціни на місці.
- Показуємо `notes` під цінами PSA: «оцінка, а не гарантована ціна», застереження про мало продажів.
- `trend` — середні ціни Cardmarket за 1 / 7 / 30 днів і тренд (EUR): короткий тренд за місяць без власної історії. Якщо звичайних цін немає — голо-варіант. `null` — менше двох значень (Pokémon без Cardmarket, інші ігри).
- Кожен успішний `GET /price` для Pokémon записує знімок ціни за сьогодні (раз на день на картку) — з цього росте історія цін.

| Код | Коли |
|---|---|
| 404 | картки немає в каталозі |
| 502 | джерело цін недоступне |
| 503 `source_not_configured` | категорія без ключа джерела |

## GET /fx

Курс, за яким застосунок показує всі ціни в одній валюті (Settings → Currency): `{"eur_usd": 1.16, "source": "EUR_USD_RATE (server setting)"}`. Курс — з налаштувань сервера, не біржовий; `eur_usd: null` — не задано, тоді застосунок показує ціни у валюті джерела.

## Історія цін (Trader)

Власні щоденні знімки ринкової ціни (`market` кожного джерела й варіанта з `raw`; перерахунок EUR→USD не пишемо). Знімки з'являються, коли хтось відкриває ціну картки, і раз на добу для всіх Pokémon-карток з колекцій і вішлістів. Історія починається з 05.12.2026 — раніших даних немає. Доступ за тарифом поки перевіряє застосунок (оплата — демо).

### GET /card-art?ids=M2a-001,M2a-002&lang=ja

Фото того самого арту для Pokémon-карток без фото в TCGdex (напр. увесь японський сет M2a чи англійські трейнер-кіти) — для сітки сету. `ids` — до 24 ID через кому (дублі ігноруються), інакше `400`; `lang` — `ja` (типово) або `en`, мова каталогу цих ID. Відповідь `{"items": [{"id": "M2a-060", "image": "https://…/high.webp", "source": "TCGdex (SV9 #033)"}]}` — лише картки, для яких знайшлося фото. Шукаємо спершу в тій самій мові за назвою, потім в іншій мові за тим самим покемоном (dexId); той самий арт = ілюстратор, HP, категорія й стадія збігаються, рідкість — якщо відома. Тож `source` може вказувати на картку іншою мовою (`TCGdex (sv09 #056)`). Те саме фото й підпис (`image_source`) віддає `GET /price/{card_id}` і кандидати скану. Результат кешуємо; збій TCGdex — картку просто пропускаємо.

### GET /price-history/{card_id}?days=365

`days` — 1…3650.

```json
{
  "card_id": "base1-4",
  "since": "2026-12-05",
  "series": [
    {"source": "TCGplayer (via TCGdex)", "variant": "holofoil", "currency": "USD", "points": [{"day": "2026-12-05", "market": 920.17}]},
    {"source": "Cardmarket (via TCGdex)", "variant": "normal", "currency": "EUR", "points": [{"day": "2026-12-05", "market": 372.28}]}
  ]
}
```
- `since: null`, `series: []` — знімків ще немає.

### POST /price-history/snapshot

Щоденний прохід по картках з колекцій і вішлістів — його викликає GitHub Actions (`.github/workflows/price-snapshots.yml`). Без ключа: раз на добу на процес, уже записані за сьогодні картки пропускаються. Відповідь `202` одразу, прохід — у фоні.

```json
{"started": true, "cards": 42}
```
- `started: false` — сьогодні прохід уже запускали.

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
Автоматично (приклад 07.12.2026): досить `card_id` і стану картки `condition`. Ціни сервер візьме сам (raw — TCGplayer USD з TCGdex, PSA 9 / PSA 10 — PokemonPriceTracker), тариф PSA обере за ціною PSA 10 і додасть оцінку доставки. Так робить застосунок:

```bash
curl -X POST http://127.0.0.1:8000/grade-advice -H "Content-Type: application/json" \
  -d '{"card_id":"swsh7-215","condition":"near_mint"}'
```
```json
{
  "expected_value_graded": 2355.09,
  "expected_profit": -124.34,
  "roi": -0.0502,
  "recommendation": "dont_grade",
  "explanation": "Очікувано втратиш гроші — краще продавати або тримати без грейду. Очікувана вартість після грейдингу $2,355.09 (PSA 10 з імовірністю 30%, PSA 9 — 50%), витрати $379.00, без грейду $2,100.43.",
  "raw_price": 2100.43,
  "psa9_price": 1950.0,
  "psa10_price": 3200.0,
  "price_sources": {"raw_price": "TCGplayer (via TCGdex)", "psa9_price": "PokemonPriceTracker", "psa10_price": "PokemonPriceTracker"},
  "grading_fee": 349.0,
  "service_level": "Super Express",
  "shipping_and_other": 30.0,
  "p10": 0.3,
  "p9": 0.5,
  "condition": "near_mint",
  "notes": ["PSA 9 / PSA 10: оцінка PokemonPriceTracker за проданими лотами eBay (і Fanatics), USD, оновлено 2026-12-07. Це не гарантована ціна продажу."]
}
```
- Вхід: `card_id` (ID з каталогу), `category` (за замовчуванням `pokemon`; для спорту — `sports`) і/або ціни `raw_price`, `psa9_price`, `psa10_price` > 0. **Ціни, передані вручну, мають пріоритет**; яких немає — сервер бере за `card_id`. Без `card_id` потрібні всі три ціни.
- Шанси: `p10`, `p9` від 0 до 1 і разом ≤ 1 — обидва або жодного. Немає — беремо за `condition` [гіпотеза]: `mint` (щойно з пакета) 50% / 40%, `near_mint` (за замовчуванням) 30% / 50%, `worn` (видимі дефекти) 3% / 20%.
- Витрати: `grading_fee` ≥ 0. Немає — тариф PSA за заявленою вартістю, тобто ціною PSA 10 (листопад 2026): Value $39.99 до $500, Standard $59.99 до $1,000, Priority $79.99 до $1,500, Express $199 до $2,500, Super Express $349 до $5,000, Premier $599 до $10,000 (дорожче — Premier і застереження в `notes`). `shipping_and_other` — доставка й страховка; немає — $30 при автотарифі або 0 при ручному `grading_fee`.
- Відповідь: ще `raw_price`, `psa9_price`, `psa10_price` — за якими цінами рахували; `price_sources` — звідки кожна (`"user"` — від користувача); `grading_fee`, `service_level` (тариф PSA або `null` при ручному fee), `shipping_and_other`, `p10`, `p9`, `condition` (`null`, якщо шанси передали явно) — з чим рахували; `notes` — застереження до цін PSA з джерела й до тарифу.
- `recommendation`: `grade` (прибуток > 20% від ціни raw) | `borderline` | `dont_grade` (у мінус).
- Для ігор без цін з грейдом (`onepiece`, `magic`, `yugioh`, `lorcana`) автоматично відповідь буде `422 prices_unavailable`: у застосунку пораду там не показуємо (показуємо лише, коли в `/price` є `graded` з `PSA 9` і `PSA 10`).
- Сценарій у застосунку: спершу запит лише з `card_id`. Якщо `422` з `code: "prices_unavailable"` — показати поля для ручного вводу цін, які назвав `detail`, і повторити запит з ними.

| Код | Коли |
|---|---|
| 404 | `card_id` немає в каталозі |
| 422 | невалідні дані, напр. `p10 + p9 > 1` або лише одна з `p10` / `p9`; `prices_unavailable` — немає `card_id` і цін або джерело не дало потрібних цін |
| 502 | каталог (TCGdex) недоступний, коли потрібна ціна raw |

---

## Портфель

Усі запити — з `X-Device-Id` (або токеном), без нього `401`. Користувач бачить і змінює лише свої позиції; чужа позиція — `404`. Зміни (POST/PATCH/DELETE) обмежені за частотою — `429` з `Retry-After`.

Позиція (`PortfolioItem`):

| Поле | Тип | Опис |
|---|---|---|
| `id` | int | ID позиції в портфелі |
| `card_id` | string | ID картки з каталогу (з `/scan` → `candidates[].id` або `/sets/{id}/cards`) |
| `category` | string | `pokemon` (за замовчуванням) \| `onepiece` \| `magic` \| `yugioh` \| `lorcana` \| `sports`; ціну беремо в джерела цієї категорії |
| `name`, `set_name`, `image` | string | з каталогу, заповнюються автоматично |
| `quantity` | int | кількість, 1–10 000 |
| `purchase_price` | float \| null | ціна купівлі за 1 шт., USD; округлюється до центів |
| `condition` | `raw` \| `graded` | у слабі чи ні |
| `grade_company`, `grade` | string \| null | напр. `PSA`, `9` |
| `variant` | string \| null | варіант ціни TCGplayer (`holofoil`, `normal`, `reverseHolofoil`…). `null` — обираємо автоматично |
| `raw_condition` | `NM` \| `LP` \| `MP` \| `HP` \| `DMG` \| null | стан raw-картки; для `graded` — завжди `null` (інакше 422) |
| `acquired_on` | string \| null | коли отримав картку, `YYYY-MM-DD`; від 1996 року до сьогодні |
| `note` | string \| null | нотатка власника, до 280 символів; порожня → `null` |
| `added_at` | string | коли додано, UTC |
| `unit_value` | float \| null | поточна ціна за 1 шт., USD; `null` — ціни немає |
| `total_value` | float \| null | `unit_value × quantity` |
| `pnl` | float \| null | прибуток / збиток: `total_value − purchase_price × quantity`; `null`, якщо не відома ціна купівлі |
| `price_source`, `price_updated` | string \| null | звідки ціна і коли оновлена |

Правила оцінки: беремо ціну `market` у USD з TCGplayer; Cardmarket (EUR) у вартість не входить, валюти не змішуємо. Грейдовані картки поки оцінюються за ціною raw — про це буде повідомлення в `notes`.

### POST /portfolio — додати картку

```bash
curl -X POST http://127.0.0.1:8000/portfolio \
  -H "Content-Type: application/json" -H "X-Device-Id: $DEVICE_ID" \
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
Обов'язкове лише `card_id`; решта має значення за замовчуванням (`category: "pokemon"`). Спортивна картка: `{"card_id":"2d14868b-f060-4830-85c8-44e1e9560b15","category":"sports"}`. Решта (`quantity: 1`, `condition: "raw"`). Грейдована картка: `{"card_id":"base1-4","condition":"graded","grade_company":"PSA","grade":"10"}`. Зі станом, датою і нотаткою: `{"card_id":"base1-4","quantity":2,"variant":"holofoil","raw_condition":"LP","acquired_on":"2026-11-30","note":"Обмін на ярмарку"}`. Ці три поля є і в `GET /portfolio`, і в експорті `GET /me/export`.

| Код | Коли |
|---|---|
| 404 | картки немає в каталозі |
| 401 | немає `X-Device-Id` / токена або вони невалідні |
| 422 | невалідні дані |
| 502 | каталог недоступний |

### GET /portfolio — колекція і її вартість

```bash
curl http://127.0.0.1:8000/portfolio -H "X-Device-Id: $DEVICE_ID"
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
- `GET /portfolio?category=sports` — лише картки цієї категорії (і підсумки лише по них); без параметра — усі.
- Позиції — від нових до старих.
- `total_value` — сума по позиціях, де є ціна; `unpriced_items` — скільки позицій без ціни.
- `total_cost` і `pnl` рахуються лише по позиціях, де вказано `purchase_price`; якщо таких немає — `null`.
- Якщо джерело цін недоступне, список однаково повертається, просто з `unit_value: null`.

### DELETE /portfolio/{item_id} — видалити картку

```bash
curl -X DELETE http://127.0.0.1:8000/portfolio/2 -H "X-Device-Id: $DEVICE_ID"
```
Відповідь `204` без тіла. `404`, якщо позиції немає або вона чужа.

---

## Акаунт

Усі запити — з токеном.

### GET /me — профіль

```json
{
  "user_id": "6f1c2a9e-1111-4c2b-9d3e-000000000001",
  "is_anonymous": true,
  "auth_provider": "anonymous",
  "created_at": "2026-11-29T18:32:09+00:00",
  "portfolio_items": 3
}
```

### GET /me/export — усі дані користувача

`{"profile": {...як /me}, "public_profile": {...} | null, "portfolio": [...], "card_marks": [...], "saved_sets": [...], "scans": [...]}` — портфель (картка, кількість, ціна купівлі, стан, грейд, дата), збережені картки й теги, публічний профіль і історія сканів (дата, що розпізнано, впевненість). Для кнопки «Завантажити мої дані».

### POST /me/claim-device — перенести колекцію з пристрою в акаунт

Заголовки: `Authorization: Bearer <токен>` **і** `X-Device-Id`. Викликати одразу після входу або реєстрації: картки, зібрані без реєстрації (і збережені картки з тегами), переходять в акаунт, профіль пристрою видаляється. Повторний виклик безпечний.

```json
{"moved_items": 2, "moved_marks": 1, "moved_sets": 0}
```

Без токена акаунта або без коректного `X-Device-Id` — `400`.

### DELETE /me — видалити акаунт

`204`. Видаляє профіль і портфель; історія сканів знеособлюється. Якщо на сервері задано `SUPABASE_SERVICE_ROLE_KEY`, спершу видаляється й обліковий запис у Supabase Auth (email, пароль), тож увійти знову з тими самими даними не вийде. Supabase не відповів — `502 upstream_error`, нічого не видалено, можна повторити. Після цього застосунок має вийти з Supabase (`signOut`). Кнопка «Видалити акаунт» обов'язкова для App Store.

## Збережені картки й теги (вішліст)

Працює і без реєстрації (`X-Device-Id`), і з акаунтом. Теги: `looking` (шукаю), `selling` (продаю), `trading` (обміняю), `just_got` (щойно отримав), `to_grade` (на грейдинг). Картки з тегами видно в публічному профілі.

### GET /marks

`{"items": [{"card_id": "sv3pt5-25", "category": "pokemon", "name": "Charmander", "set_name": "151", "image": "https://assets.tcgdex.net/en/sv/sv3pt5/25/high.webp", "saved": true, "tags": ["looking"], "updated_at": "..."}]}`

### PUT /marks/{card_id}

Тіло: `{"saved": true, "tags": ["looking", "trading"], "name": "...", "set_name": "...", "image": "https://assets.tcgdex.net/..."}` (усі поля необов'язкові; `name`/`image` потрібні лише для карток, яких немає в каталозі цін). `category` — гра картки (`pokemon`, `onepiece`, `magic`, `yugioh`, `lorcana`, `sports`): нова позначка без неї — `pokemon`, наявна без неї гру не міняє. Для інших ігор, ніж Pokémon, обов'язкова `name` (каталог цін тут — лише Pokémon), інакше `404`. Застосунок фільтрує за `category` Collection → Saved. Відповідь — позначка або `null`, якщо після зміни вона порожня (не збережена і без тегів) і тому видалена.

### DELETE /marks/{card_id} — `204`.

## Збережені сети

Працює і без реєстрації (`X-Device-Id`), і з акаунтом; список бачить лише власник. Сет визначають `category` + `lang` (`en` | `ja`) + `set_id`. Query-параметр `?category=` (`pokemon` за замовчуванням, `onepiece`, `magic`, `yugioh`, `lorcana`, `sports`) — у PUT і DELETE; для всіх категорій, крім Pokémon, `lang` = `en`, а `set_id` — ID сету з `/sets?category=…` (до 128 символів). При вході в акаунт переносяться разом із портфелем (`/me/claim-device` → `moved_sets`).

### GET /saved-sets

`{"items": [{"set_id": "sv10.5b", "category": "pokemon", "lang": "en", "name": "Black Bolt", "logo": "https://assets.tcgdex.net/en/sv/sv10.5b/logo", "saved_at": "..."}]}` — новіші першими.

### PUT /saved-sets/{lang}/{set_id}

Тіло: `{"name": "Black Bolt", "logo": "https://assets.tcgdex.net/..."}` (`logo` необов'язкове: лише з `assets.tcgdex.net` або іконка сету Magic з `svgs.scryfall.io`). Повторний запит не створює дубль, а оновлює назву й лого. Відповідь — збережений сет.

### DELETE /saved-sets/{lang}/{set_id} — `204`.

## Профіль і друзі

Потрібен акаунт: без нього `403` з `code: "account_required"`. Профіль створюється автоматично: нік `@collector123456` і ім'я `Collector 123456` (ті самі цифри, щоб нових людей можна було розрізнити; email в ім'я не беремо — профіль публічний). Нік і ім'я можна змінити.

| Запит | Що робить |
|---|---|
| `GET /me/profile` | мій профіль `{"handle", "display_name", "city", "bio"}` |
| `PUT /me/profile` | змінити; `handle` — 3–30 символів `a-z0-9_.`; зайнятий — `409 handle_taken` |
| `GET /users/search?q=` | пошук за ніком або ім'ям; кожен з `relation`: `self` / `friend` / `incoming` / `outgoing` / `none` і `request_id` |
| `GET /users/{handle}` | публічний профіль: + `friends_count`, `tagged_cards`, `hosting` (майбутні публічні івенти). Без акаунта теж працює |
| `GET /friends` | `{"friends": [...], "incoming": [{id, user, created_at}], "outgoing": [...]}` |
| `POST /friends/requests` | `{"handle": "ash.binder"}`; якщо людина вже надіслала запит вам — ви одразу друзі |
| `POST /friends/requests/{id}/accept` | прийняти вхідний запит |
| `DELETE /friends/requests/{id}` | відхилити вхідний або скасувати свій |
| `DELETE /friends/{handle}` | прибрати з друзів |

## Івенти

Перегляд — без акаунта; створення, RSVP і запрошення — з акаунтом. Видимість: `public` (усім), `friends` (друзям хоста й запрошеним), `private` (лише запрошеним). Категорії: `tournament`, `trade_night`, `meetup`, `card_show`, `release`, `other`. Обкладинки: `navy`, `gold`, `sky`, `sunset`, `forest`, `berry`. Час — ISO 8601 з часовим поясом.

### GET /events

Параметри: `scope` (`all` — майбутні, за замовчуванням; `going`, `interested`, `invited`, `hosting`, `past`), `city`, `q` (назва, місце, адреса, хост), `category` (можна кілька), `bbox=min_lat,min_lng,max_lat,max_lng` (для карти), `starts_after`, `starts_before`, `limit` (≤100), `offset`.

```json
{"items": [{"id": 1, "title": "Pokémon Trade Night Warsaw", "category": "trade_night", "starts_at": "...", "ends_at": "...",
  "city": "Warsaw", "venue": "...", "address": "...", "lat": 52.22, "lng": 21.01, "capacity": 60, "entry_fee": null,
  "visibility": "public", "cover": "gold", "host": {"handle": "mintbinder", ...}, "going_count": 3, "interested_count": 0,
  "my_status": null, "is_host": false, "friends_going": []}], "total": 12}
```

### GET /events/cities

Міста з майбутніми івентами: `[{"city": "Warsaw", "count": 3, "lat": 52.22, "lng": 21.01}]`.

### GET /events/{id}

Як у списку, плюс `description`, `going` (хто йде), `invited_by`, `can_invite`, `hosts` (головний хост першим, далі співорганізатори), `can_announce` (поточний користувач — організатор), `announcements` (останні 3, новіші першими) і `announcements_count`. Приватний чужий івент — `404`.

### POST /events, PATCH /events/{id}, DELETE /events/{id}

Тіло POST: `title` (3–120), `category`, `starts_at`, `ends_at?`, `city`, `venue?`, `address?`, `lat`, `lng`, `capacity?`, `entry_fee?`, `visibility`, `cover`, `description?`. PATCH — будь-які з цих полів. Редагувати й видаляти може лише хост (`403`). Хост автоматично «going».

### PUT /events/{id}/rsvp

`{"status": "going" | "interested" | "declined" | "none"}`. Місць немає — `409 event_full`. Повертає оновлений івент.

### POST /events/{id}/invites

`{"handles": ["ash.binder", "misty_holo"]}` — запросити друзів (лише друзів; запрошувати може хост або той, хто йде). Відповідь: `{"invited": 2, "skipped": []}`.

### POST /events/{id}/cohosts, DELETE /events/{id}/cohosts/{handle}

Співорганізатори (лише головний хост, інакше `403`). POST `{"handle": "ash.binder"}`: немає такого ніка — `404`, нік самого хоста — `400`, повтор — без змін. Співорганізатор автоматично «going», бачить свій івент навіть приватним і може публікувати анонси. DELETE з невідомим ніком — без помилки. Обидва повертають оновлений івент.

### Анонси (Blast у Luma)

- `GET /events/{id}/announcements` — усі анонси, новіші першими: `{"items": [{"id": 1, "author": {...}, "title": "Doors at 6 PM", "body": "...", "created_at": "...", "can_delete": false}]}`.
- `POST /events/{id}/announcements` — `{"title?": "≤120", "body": "1–4000"}`, лише організатори (`403`). Відповідь `201` з анонсом.
- `DELETE /events/{id}/announcements/{announcement_id}` — автор або головний хост, `204`; чужий — `403`, немає — `404`.

## Чати

Лише з акаунтом (без нього — `403 account_required`). Писати можна будь-кому з профілем, не лише друзям. Чужий чат — `404`. Нових повідомлень сервер сам не надсилає: застосунок опитує `GET /chats/{id}/messages?after_id=…` (відкритий чат) і `GET /chats/unread` (значок).

| Запит | Що робить |
| --- | --- |
| `GET /chats` | мої чати, новіші розмови першими: `{"items": [{"id", "is_group", "title", "members": [профілі без мене], "last_message", "unread", "updated_at"}], "unread_total"}`. Порожній чат видно лише тому, хто його створив |
| `GET /chats/unread` | `{"unread": 3}` — для значка |
| `POST /chats` | `{"handles": ["ash.binder"], "title?": "≤80"}`. Один нік без назви — особистий чат (повторний запит повертає той самий, з будь-якого боку), інакше груповий (до 20 людей; без назви — імена учасників). Невідомий нік — `404`, лише свій — `400` |
| `GET /chats/{id}` | назва, учасники, останнє повідомлення, непрочитані. Для групи — `avatar_url` (шлях на цьому API або `null`), `admin` (нік адміна: хто створив, а якщо вийшов — найдавніший учасник) і `can_manage` (я адмін); в особистому `admin: null` |
| `PATCH /chats/{id}` | `{"title": "1–80"}` — перейменувати групу; будь-хто з учасників. Особистий чат — `400`. Відповідь — чат |
| `POST /chats/{id}/members` | `{"handles": ["carol"]}` — додати людей у групу; будь-хто з учасників. Уже присутні — без змін, невідомий нік — `404`, разом понад 20 — `400`. Відповідь — чат |
| `DELETE /chats/{id}/members/{handle}` | прибрати учасника; лише адмін (`403`). Себе — `400` (для цього `leave`), немає в групі — `404`. Відповідь — чат |
| `PUT /chats/{id}/avatar` | multipart, поле `image` (JPEG / PNG / WebP / GIF, ≤ `MAX_IMAGE_MB`) — фото групи; будь-хто з учасників. Сервер обрізає по центру до 256 × 256 і перекодовує в JPEG без EXIF. Особистий чат — `400`, не картинка — `415`, завелике — `413`. Відповідь — чат з `avatar_url` |
| `DELETE /chats/{id}/avatar` | прибрати фото групи. Відповідь — чат з `avatar_url: null` |
| `GET /chat-avatars/{token}.jpg` | саме фото, **без входу**: токен випадковий, нове фото — нова адреса. `Cache-Control: immutable` на рік, `Cross-Origin-Resource-Policy: cross-origin` (веб-застосунок на іншому домені). Немає — `404` |
| `POST /chats/{id}/leave` | вийти з групи (`204`); з особистого — `400`. Останній, хто вийшов, видаляє чат |
| `GET /chats/{id}/messages` | `{"items": [{"id", "sender", "body", "created_at", "mine"}], "has_more"}` від старіших до новіших; `before_id` — старіші (гортання вгору), `after_id` — новіші (опитування), `limit` ≤100 |
| `POST /chats/{id}/messages` | `{"body": "1–2000"}` → `201` з повідомленням |
| `POST /chats/{id}/read` | позначити все прочитаним (`204`) |

## Обмеження MVP

- Дані зберігаються в Postgres на сервері (локально — SQLite). Якщо сервер запущено без `DATABASE_URL`, використовується SQLite у контейнері, і дані зникають після редеплою.
- Безпека й захист даних — [../docs/security.md](../docs/security.md).
- One Piece, Magic, Yu-Gi-Oh!, Lorcana (JustTCG): безкоштовний ключ — 100 запитів на добу і лише некомерційне використання; для запуску потрібен платний тариф. Цін з грейдом немає.
- Спортивні картки (CardSight AI): безкоштовний ключ — 750 запитів на місяць; PSA-ціни лише для карток із продажами з грейдом за 90 днів.
- Ціни PSA 9/10: безкоштовний ключ PokemonPriceTracker дає ≈ 50 нових карток на добу (кожна — 2 кредити, далі кеш на добу). Портфель грейдовані картки поки оцінює за ціною raw.

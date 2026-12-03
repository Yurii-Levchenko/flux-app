# ADR-0014: Каталоги за категоріями: JustTCG (One Piece, Magic, Yu-Gi-Oh!, Lorcana) і CardSight AI (спорт)

- **Статус:** прийнято
- **Дата:** 03.12.2026

## Контекст

До цього рішення застосунок знав лише Pokémon: каталог і ціни raw — TCGdex (ADR-0006), PSA 9 / PSA 10 — PokemonPriceTracker (ADR-0013). За звітом Collectr mid-2026 Pokémon — 65% активності колекціонерів, One Piece — 17% і росте найшвидше; далі Magic, Yu-Gi-Oh!, Lorcana. Колега попросив додати спортивні картки.

Обмеження: захист 07.12.2026, тож потрібні безкоштовні тарифи, що працюють одразу, без ручного схвалення (HobbyCardIndex дає безкоштовний місяць лише за заявкою — відкинули).

## Рішення

Категорія картки: `pokemon | onepiece | magic | yugioh | lorcana | sports`, за замовчуванням `pokemon`. Кожна категорія — свій каталог за портом `SetCatalog` (`services/ports.py`: `list_sets`, `set_cards`, `get_price`):

| Категорія | Джерело | Адаптер / сервіс | Ціни |
|---|---|---|---|
| pokemon | TCGdex (+ PokemonPriceTracker для PSA) | `integrations/tcgdex.py`, `services/tcg_catalogs.py` (`TcgdexSetCatalog`) | raw + PSA 9/10, як і раніше |
| onepiece, magic, yugioh, lorcana | **JustTCG**, один ключ на всі ігри | `integrations/justtcg.py`, `services/tcg_catalogs.py` (`JustTcgCatalog`) | raw за станом картки (Near Mint, якщо є), без грейду |
| sports | **CardSight AI** | `integrations/cardsight.py`, `services/sports_catalog.py` (`CardSightCatalog`) | raw і PSA 9/10 — медіана продажів eBay за 90 днів |

- Ендпоінти: `GET /sets?category=`, `GET /sets/{set_id}/cards?category=&offset=`, `GET /price/{card_id}?category=`, `GET /portfolio?category=`, `category` у `POST /portfolio` і `POST /grade-advice`, `GET /images/sports/{card_id}`.
- `portfolio_items.category` — колонка з check-обмеженням (міграція `c3d5e7f9a1b2`), наявні позиції — `pokemon`. Ціну позиції беремо в джерела її категорії.
- Pokémon у застосунку й далі йде з TCGdex напряму (як було); `GET /sets?category=pokemon` є, щоб контракт був однаковий.
- **Спорт:** «сет» — реліз CardSight (продуктова лінійка, напр. 2023 Panini Prizm Draft Picks), бо колекціонери спортивних карток мислять релізами; підсет (Base Set, Autographs) — у полі `rarity`. Список — свіжі релізи (поточний рік − 2) п'яти видів спорту: baseball, basketball, football, hockey, soccer. CardSight віддає окремі продажі, тому ціну рахуємо самі: медіана, базова версія картки має пріоритет над паралелями (Gold /10 у рази дорожча).
- **Зображення спортивних карток** віддає наш бекенд (`/images/sports/{id}`), бо ключ CardSight не можна передавати в застосунок. Запити зображень у ліміт CardSight не рахуються.
- **Кеш щонайменше 24 години** (`CATALOG_CACHE_TTL_SECONDS`, менше конфіг не прийме): списки сетів, сторінки карток, ціни, зображення. JustTCG віддає ціни разом з картками — екран картки після списку сету не витрачає запит.
- **Без ключа** категорії немає в контейнері → `503` з кодом `source_not_configured`. **Помилка джерела** (мережа, ліміт, 5xx) → `502 upstream_error`. Ніколи не 500. Портфель при збої джерела показує позицію без ціни.

Перевірка запитами 03.12.2026 (5 запитів CardSight, 4 — JustTCG):
- CardSight: `GET /v1/catalog/sets` — 1 502 сети 2023 року від Panini; `GET /v1/pricing/{id}` для Victor Wembanyama (2023 Prizm Draft Picks #2) — raw $13,99–59,99 і **PSA 10: $106,63 і $265**; для дешевої картки (James Conner) продажів із грейдом немає.
- JustTCG: `GET /v1/games` — One Piece (7 561 картка), Magic (117 649), Yu-Gi-Oh! (47 072), Lorcana (3 804); `GET /v1/sets?game=one-piece-card-game` — 121 сет; `GET /v1/cards` — Shanks OP01-120 Near Mint Foil $3 998,74, оновлено того ж дня.

Ліміти й умови:
- JustTCG Free: 1 000 запитів на місяць, 100 на добу, 10 на хвилину, 20 карток за запит. **Free — лише особисте некомерційне використання**; показ цін користувачам — на платних тарифах від $19/міс (https://justtcg.com/pricing, https://justtcg.com/terms §7, редакція 17.11.2026).
- CardSight Free: 750 запитів на місяць, 4 на секунду. Умови дозволяють вбудовувати в застосунок для кінцевих користувачів; кеш — лише короткостроковий, з регулярним оновленням, без копіювання каталогу (https://cardsight.ai/pricing, https://cardsight.ai/terms §3(c), редакція 29.11.2026).

## Розглянуті альтернативи

- **HobbyCardIndex** — каталог сетів, raw і PSA для спорту й TCG, але API лише на комерційних тарифах (від $99/міс); безкоштовний місяць — за заявкою з ручним розглядом, не встигаємо до 07.12.
- **SportsCardsPro (PriceCharting)** — платна підписка, комерційне використання лише за письмовою згодою.
- **eBay Browse API** — лише активні оголошення; продані лоти — Marketplace Insights, закритий доступ (Limited Release).
- **TCG API, Scrydex** — без безкоштовного тарифу, придатного для застосунку.
- **JustTCG для спорту** — спортивних карток немає (`GET /v1/games`).

## Наслідки

+ Шість категорій без витрат на захисті; нове джерело = новий клас із протоколом `SetCatalog`.
+ Порада «грейдити чи ні» працює і для спорту (PSA з CardSight).
− **JustTCG Free не можна використовувати для реальних користувачів** — перед запуском потрібен Starter ($19/міс).
− Малі ліміти: 100 запитів на добу (JustTCG) — це ≈ 100 нових сторінок сетів чи карток на добу на всі ігри; 750 на місяць (CardSight). Кеш у пам'яті процесу: після перезапуску Render запити витрачаються знову.
− У JustTCG немає зображень карток — у застосунку плитки з назвою й номером.
− Для спорту ціни в списку сету не показуємо (окремий запит на картку), лише на екрані картки.
− PSA-ціни спортивних карток є лише там, де були продажі з грейдом за 90 днів; при < 3 продажах — застереження в `notes`.

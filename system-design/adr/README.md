# Architecture Decision Records

Кожне важливе технічне рішення — окремий файл. Рішення не редагуємо заднім числом: якщо змінюємо, пишемо новий ADR зі статусом «замінює ADR-000N».

| № | Рішення | Статус |
|---|---|---|
| [ADR-0001](0001-record-architecture-decisions.md) | Фіксувати архітектурні рішення в ADR | прийнято |
| [ADR-0002](0002-modular-monolith-python-fastapi.md) | Модульний моноліт на Python + FastAPI | прийнято |
| [ADR-0003](0003-postgres-supabase-database.md) | PostgreSQL (Supabase) як основна БД, SQLite локально | прийнято |
| [ADR-0004](0004-supabase-auth-jwt.md) | Автентифікація: Supabase Auth, JWT через JWKS, анонімний вхід | прийнято |
| [ADR-0005](0005-claude-vision-recognition.md) | Розпізнавання карток: Claude (vision) зі структурованим виводом | прийнято |
| [ADR-0006](0006-tcgdex-catalog-and-prices.md) | Каталог і ціни Pokémon: TCGdex | прийнято |
| [ADR-0007](0007-layered-architecture-ports-and-adapters.md) | Шари і порти/адаптери всередині моноліту | прийнято |
| [ADR-0008](0008-docker-render-deployment.md) | Деплой: Docker-образ на Render | прийнято |
| [ADR-0009](0009-observability-stack.md) | Спостережуваність: JSON-логи, Prometheus, OpenTelemetry, Telegram | прийнято |
| [ADR-0010](0010-expo-react-native-client.md) | Мобільний клієнт: Expo (React Native) | прийнято |
| [ADR-0011](0011-privacy-by-design.md) | Приватність за замовчуванням: мінімізація даних і права користувача | прийнято |
| [ADR-0012](0012-consistency-and-transactions.md) | Модель узгодженості: CP для даних користувача, AP для довідкових даних | прийнято |
| [ADR-0013](0013-pokemonpricetracker-graded-prices.md) | Ціни PSA 9 / PSA 10: PokemonPriceTracker | прийнято |
| [ADR-0014](0014-multi-tcg-and-sports-catalogs.md) | Каталоги за категоріями: JustTCG (One Piece, Magic, Yu-Gi-Oh!, Lorcana) і CardSight AI (спорт) | прийнято |

## Шаблон

```markdown
# ADR-NNNN: Назва рішення

- **Статус:** запропоновано | прийнято | замінено ADR-NNNN
- **Дата:** ДД.ММ.РРРР

## Контекст
Яку проблему розв'язуємо, які обмеження.

## Рішення
Що обрали і як саме.

## Розглянуті альтернативи
Що ще розглядали і чому ні.

## Наслідки
Що стає простіше (+), що складніше (−), що треба зробити далі.
```

"""Спортивні картки з CardSight AI (ADR-0014): каталог релізів і карток, ціни raw і PSA 9 / PSA 10.

- «Сет» для спорту — реліз (продуктова лінійка: 2023 Panini Prizm Draft Picks); підсет (Base Set, Autographs)
  показуємо в полі `rarity` картки.
- CardSight віддає окремі продажі eBay, а не готову ціну: ціна — медіана продажів за 90 днів.
  Базова версія картки має пріоритет над паралелями (Gold /10 коштує в рази дорожче).
- Кеш на добу: безкоштовний ключ — 750 запитів на місяць. Умови CardSight дозволяють лише короткостроковий кеш.
"""

import asyncio
import statistics
from collections.abc import Callable
from datetime import date
from typing import Any

from app.core.cache import TTLCache
from app.core.errors import AppError, NotFoundError
from app.domain.set_codes import SPORTS_MAKERS, set_code
from app.integrations.cardsight import SOURCE as CARDSIGHT
from app.integrations.cardsight import CardSightClient, CsItem
from app.schemas import CardBrief, PricePoint, PriceResponse, SetBrief
from app.services.ports import CardPage

SETS_KEY = "sets"
PERIOD = "90d"
PERIOD_DAYS = 90
# Види спорту в CardSight (shortname сегмента) → підпис у застосунку.
SEGMENTS = {
    "baseball": "Baseball",
    "basketball": "Basketball",
    "football": "Football",
    "hockey": "Hockey",
    "soccer": "Soccer",
}
RELEASES_PER_SPORT = 20
# Скільки років назад показуємо релізи: нові продажі є переважно для свіжих лінійок.
RECENT_YEARS = 2
# Пауза між запитами списку: 5 запитів поспіль без паузи перевищують ліміт 4 на секунду (429, перевірено 03.12.2026).
REQUEST_GAP_SECONDS = 0.3
COVER_TRIES = 5  # скільки карток релізу перевірити на наявність фото для обкладинки
GRADED_COMPANY = "PSA"
GRADES = {"9": "PSA 9", "10": "PSA 10"}
# Менше продажів — показуємо застереження.
MIN_SALES = 3
IMAGE_CACHE_ENTRIES = 500


def image_path(card_id: str) -> str:
    """Зображення віддає наш бекенд (ключ CardSight не можна передавати в застосунок)."""
    return f"/images/sports/{card_id}"


class CardSightCatalog:
    source = CARDSIGHT

    def __init__(
        self,
        client: CardSightClient,
        page_size: int,
        ttl_seconds: float,
        max_entries: int,
        *,
        today: Callable[[], date] = date.today,
        request_gap: float = REQUEST_GAP_SECONDS,
    ) -> None:
        self._client = client
        self._gap = request_gap
        self._page_size = page_size
        self._today = today
        self._sets: TTLCache[list[SetBrief]] = TTLCache(ttl_seconds, 1)
        self._pages: TTLCache[CardPage] = TTLCache(ttl_seconds, max_entries)
        self._prices: TTLCache[PriceResponse | None] = TTLCache(ttl_seconds, max_entries)
        self._images: TTLCache[bytes | None] = TTLCache(ttl_seconds, IMAGE_CACHE_ENTRIES)
        # Реліз → перша картка: обкладинка плитки. Беремо з першої сторінки карток, коли реліз уже відкривали,
        # без окремих запитів (100 релізів = 100 запитів, а ліміт — 750 на місяць).
        self._covers: TTLCache[str] = TTLCache(ttl_seconds, max_entries)

    async def list_sets(self) -> list[SetBrief]:
        sets = await self._sets.get_or_load(SETS_KEY, self._load_sets)
        return [
            s.model_copy(update={"logo": image_path(cover)}) if (cover := self._covers.get(s.id)) else s for s in sets
        ]

    async def _load_sets(self) -> list[SetBrief]:
        min_year = self._today().year - RECENT_YEARS
        sets: list[SetBrief] = []
        # Послідовно, а не разом: ліміт безкоштовного ключа — 4 запити на секунду.
        for i, (segment, label) in enumerate(SEGMENTS.items()):
            if i:
                await asyncio.sleep(self._gap)
            releases = await self._client.releases(segment, min_year, RELEASES_PER_SPORT)
            sets.extend(
                SetBrief(
                    id=r["id"],
                    name=r["name"],
                    category="sports",
                    series=label,
                    year=r.get("year"),
                    code=set_code(r["name"], SPORTS_MAKERS),
                )
                for r in releases
                if r.get("id") and r.get("name")
            )
        return sorted(sets, key=lambda s: (s.year or "", s.name), reverse=True)

    async def set_cards(self, set_id: str, offset: int = 0) -> CardPage:
        return await self._pages.get_or_load(f"{set_id}:{offset}", lambda: self._load_page(set_id, offset))

    async def _load_page(self, set_id: str, offset: int) -> CardPage:
        items, total = await self._client.release_cards(set_id, offset, self._page_size)
        cards = [
            CardBrief(
                id=c["id"],
                name=c.get("name") or c["id"],
                category="sports",
                number=c.get("number"),
                set_id=set_id,
                set_name=release_name(c.get("releaseYear"), c.get("releaseName")),
                rarity=c.get("setName"),
                image=image_path(c["id"]),
            )
            for c in items
            if c.get("id")
        ]
        if offset == 0 and cards:
            await self._pick_cover(set_id, cards)
        end = offset + len(items)
        return CardPage(cards, end if items and end < total else None)

    async def get_price(self, card_id: str) -> PriceResponse:
        price = await self._prices.get_or_load(card_id, lambda: self._load_price(card_id))
        if price is None:
            raise NotFoundError(f"Картку {card_id} не знайдено")
        return price

    async def _load_price(self, card_id: str) -> PriceResponse | None:
        data = await self._client.pricing(card_id, PERIOD)
        return parse_cardsight_price(card_id, data) if data else None

    async def _pick_cover(self, set_id: str, cards: list[CardBrief]) -> None:
        """Обкладинка — перша картка, в якої CardSight справді має фото (у багатьох його немає — 404).
        Спершу гравці з базового підсету, а не «Redemption Card» з логотипом ліги. Запити зображень у ліміт
        CardSight не рахуються, а фото однаково кешуються для екрана сету."""
        base = [c for c in cards if (c.rarity or "").lower() == "base set"]
        for card in (base + [c for c in cards if c not in base])[:COVER_TRIES]:
            try:
                has_photo = await self.image(card.id) is not None
            except AppError:
                return  # джерело фото збоїть — без обкладинки, плитка покаже код
            if has_photo:
                self._covers.set(set_id, card.id)
                return

    async def image(self, card_id: str) -> bytes | None:
        return await self._images.get_or_load(card_id, lambda: self._client.image(card_id))


def release_name(year: Any, name: Any) -> str | None:
    parts = [str(p) for p in (year, name) if p]
    return " ".join(parts) or None


def prefer_base(records: list[CsItem]) -> tuple[list[float], bool]:
    """Ціни продажів базової версії картки; якщо їх немає — усіх паралелей. (ціни, чи це база)."""
    valid = [r for r in records if isinstance(r.get("price"), int | float) and r["price"] > 0]
    base = [float(r["price"]) for r in valid if not r.get("parallel_id")]
    return (base, True) if base else ([float(r["price"]) for r in valid], False)


def latest(records: list[CsItem]) -> str | None:
    dates = [str(r["date"]) for r in records if r.get("date")]
    return max(dates) if dates else None


def parse_cardsight_price(card_id: str, data: CsItem) -> PriceResponse:
    card = data.get("card") or {}
    card_set = card.get("set") or {}
    notes: list[str] = []

    raw_records = [r for r in (data.get("raw") or {}).get("records") or [] if isinstance(r, dict)]
    prices, is_base = prefer_base(raw_records)
    raw: list[PricePoint] = []
    if prices:
        raw.append(
            PricePoint(
                source=f"{CARDSIGHT} (eBay)",
                currency="USD",
                low=min(prices),
                market=round(statistics.median(prices), 2),
                high=max(prices),
                updated=latest(raw_records),
                variant="base" if is_base else "parallels",
            )
        )
        what = "базової версії" if is_base else "паралелей (продажів базової версії немає)"
        notes.append(
            f"Ціна raw — медіана {len(prices)} продажів {what} на eBay за {PERIOD_DAYS} днів ({CARDSIGHT}), USD."
        )
    else:
        notes.append(f"За {PERIOD_DAYS} днів немає продажів raw.")

    graded: dict[str, float] = {}
    few: list[str] = []
    for company in data.get("graded") or []:
        if not isinstance(company, dict) or company.get("company_name") != GRADED_COMPANY:
            continue
        for grade in company.get("grades") or []:
            label = GRADES.get(str(grade.get("grade_value")))
            if not label:
                continue
            grade_prices, _ = prefer_base([r for r in grade.get("records") or [] if isinstance(r, dict)])
            if grade_prices:
                graded[label] = round(statistics.median(grade_prices), 2)
                if len(grade_prices) < MIN_SALES:
                    few.append(label)
    if graded:
        notes.append(f"{' / '.join(sorted(graded))}: медіана продажів eBay за {PERIOD_DAYS} днів ({CARDSIGHT}), USD.")
        if few:
            notes.append(f"Оцінка {', '.join(sorted(few))} спирається на мало продажів — може бути неточною.")
    else:
        notes.append(f"Немає продажів PSA 9/10 за {PERIOD_DAYS} днів.")

    return PriceResponse(
        card_id=card_id,
        category="sports",
        name=card.get("name") or card_id,
        number=card.get("number"),
        set_name=release_name(card_set.get("year"), card_set.get("release")) or card_set.get("name"),
        image=image_path(card_id),
        raw=raw,
        graded=graded or None,
        graded_source=CARDSIGHT if graded else None,
        notes=notes,
    )

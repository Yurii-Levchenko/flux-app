"""Спортивні картки з CardSight AI (ADR-0014): каталог релізів і карток, ціни raw і PSA 9 / PSA 10.

- «Сет» для спорту — реліз (продуктова лінійка: 2023 Panini Prizm Draft Picks); підсет (Base Set, Autographs)
  показуємо в полі `rarity` картки.
- CardSight віддає окремі продажі eBay, а не готову ціну: ціна — медіана продажів за 90 днів.
  Базова версія картки має пріоритет над паралелями (Gold /10 коштує в рази дорожче).
- Кеш на добу: безкоштовний ключ — 750 запитів на місяць. Умови CardSight дозволяють лише короткостроковий кеш.
"""

import asyncio
import logging
import statistics
from collections.abc import Callable
from datetime import date
from typing import Any

from app.core.cache import Cache, CacheFactory, TTLCache, memory_caches
from app.core.errors import AppError, NotFoundError
from app.domain.set_codes import SPORTS_MAKERS, set_code
from app.integrations.cardsight import SOURCE as CARDSIGHT
from app.integrations.cardsight import CardSightClient, CsItem
from app.schemas import CardBrief, CardReading, CatalogCandidate, PricePoint, PriceResponse, SetBrief
from app.services.ports import CardPage

log = logging.getLogger(__name__)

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
GRADED_COMPANY = "PSA"
GRADES = {"9": "PSA 9", "10": "PSA 10"}
# Менше продажів — показуємо застереження.
MIN_SALES = 3
PHOTO_CHECKS_AT_ONCE = 4
IMAGE_CACHE_ENTRIES = 500
# Скан: скільки карток беремо з пошуку CardSight і скільки показуємо, якщо номер не прочитався.
SEARCH_TAKE = 20
UNSURE_CANDIDATES = 10
BASE_SET = "base set"
# Обкладинки сетів: фото першої картки, яке точно є в CardSight. Сети з фото застосунок ставить першими.
# Перевірка — перша сторінка кожного сету (1 запит із місячного ліміту на сет; фото в ліміт не рахуються),
# у фоні, щоб список сетів не чекав. Результат тримаємо 30 днів: фото в CardSight з'являються, але не зникають.
COVER_TTL_SECONDS = 30 * 86400
NO_COVER = ""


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
        caches: CacheFactory = memory_caches,
    ) -> None:
        self._client = client
        self._gap = request_gap
        self._page_size = page_size
        self._today = today
        self._sets: Cache[list[SetBrief]] = caches("cardsight:sets", list[SetBrief], ttl_seconds, 1)
        self._pages: Cache[CardPage] = caches("cardsight:pages", CardPage, ttl_seconds, max_entries)
        self._prices: Cache[PriceResponse | None] = caches(
            "cardsight:prices", PriceResponse | None, ttl_seconds, max_entries
        )
        self._search: Cache[list[CsItem]] = caches("cardsight:search", list[CsItem], ttl_seconds, max_entries)
        self._covers: Cache[str] = caches("cardsight:covers", str, max(ttl_seconds, COVER_TTL_SECONDS), 1000)
        self._probe: asyncio.Task[None] | None = None
        # Фото — байти, у БД не кладемо: браузер і так кешує їх на добу (Cache-Control).
        self._images: TTLCache[bytes | None] = TTLCache(ttl_seconds, IMAGE_CACHE_ENTRIES)

    async def find_candidates(self, reading: CardReading, limit: int = 5) -> list[CatalogCandidate]:
        """Кандидати для скану: ім'я гравця + номер, а якщо так нічого немає — лише ім'я. Пошук CardSight
        знаходить і спільні картки (Thompson/Thompson/Wembanyama), тому сортуємо самі: точне ім'я, номер,
        рік і лінійка з фото, базовий підсет. Запити — з місячного ліміту (750), тож кешуємо."""
        name = (reading.name_en or reading.name or "").strip()
        if not name:
            return []
        number = sports_number(reading.number)
        items: list[CsItem] = []
        if number:
            items = await self._search.get_or_load(
                f"{name}|{number}", lambda: self._client.search_cards(name, number, SEARCH_TAKE)
            )
        if not items:
            items = await self._search.get_or_load(
                f"{name}|", lambda: self._client.search_cards(name, None, SEARCH_TAKE)
            )
        valid = [c for c in items if c.get("id")]
        ranked = sorted(valid, key=lambda c: sports_rank(c, name, number, reading))
        top = ranked[: limit if number else max(limit, UNSURE_CANDIDATES)]
        photos = await self._has_photos([c["id"] for c in top])
        return [
            CatalogCandidate(
                id=c["id"],
                category="sports",
                name=c.get("name") or c["id"],
                number=c.get("number"),
                set_name=" · ".join(
                    p for p in (release_name(c.get("releaseYear"), c.get("releaseName")), c.get("setName")) if p
                )
                or None,
                image=image_path(c["id"]) if has_photo else None,
            )
            for c, has_photo in zip(top, photos, strict=True)
        ]

    async def list_sets(self) -> list[SetBrief]:
        # Зображень релізів у CardSight немає: обкладинка — фото першої картки, якщо воно є; інакше плитка з кодом.
        sets = await self._sets.get_or_load(SETS_KEY, self._load_sets)
        unknown = [s.id for s in sets if self._covers.get(s.id) is None]
        if unknown and (self._probe is None or self._probe.done()):
            self._probe = asyncio.create_task(self._probe_covers(unknown))
        return [self._with_cover(s) for s in sets]

    def _with_cover(self, s: SetBrief) -> SetBrief:
        card_id = self._covers.get(s.id)
        return s.model_copy(update={"logo": image_path(card_id)}) if card_id else s

    async def _probe_covers(self, set_ids: list[str]) -> None:
        """Перша сторінка кожного сету — по черзі, з паузою (ліміт 4 запити на секунду). Сторінка може бути
        з кешу, тож фото підтверджуємо тут (запити фото в ліміт не рахуються)."""
        try:
            for set_id in set_ids:
                if self._covers.get(set_id) is not None:
                    continue  # дублікат сету в кількох видах спорту
                page = await self.set_cards(set_id)
                cover = await self._confirmed_cover([c.id for c in page.cards if c.image])
                if cover is not None:
                    self._covers.set(set_id, cover)
                await asyncio.sleep(self._gap)
        except AppError:
            return  # ліміт або збій CardSight — решту перевіримо при наступному відкритті списку
        except Exception:
            log.exception("перевірка обкладинок сетів спорту впала")

    async def _confirmed_cover(self, card_ids: list[str]) -> str | None:
        """Перша картка, чиє фото справді завантажилось. NO_COVER — лише якщо в усіх справді 404;
        None — не вдалося перевірити (429 тощо): не записуємо, спробуємо наступного разу, а не через 30 днів."""
        unsure = False
        for card_id in card_ids:
            try:
                if await self.image(card_id) is not None:
                    return card_id
            except AppError:
                unsure = True
            await asyncio.sleep(self._gap)
        return None if unsure else NO_COVER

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
        valid = [c for c in items if c.get("id")]
        cards = [
            CardBrief(
                id=c["id"],
                name=c.get("name") or c["id"],
                category="sports",
                number=c.get("number"),
                set_id=set_id,
                set_name=release_name(c.get("releaseYear"), c.get("releaseName")),
                rarity=c.get("setName"),
                image=image_path(c["id"]) if has_photo else None,
            )
            for c, has_photo in zip(valid, await self._has_photos([c["id"] for c in valid]), strict=True)
        ]
        if offset == 0 and (cover := next((c.id for c in cards if c.image and self._images.get(c.id)), None)):
            self._covers.set(set_id, cover)  # людина відкрила сет — фото вже підтверджене, обкладинка є одразу
        end = offset + len(items)
        return CardPage(cards, end if items and end < total else None)

    async def _has_photos(self, card_ids: list[str]) -> list[bool]:
        """Чи є фото в CardSight (у свіжих релізах здебільшого немає — 404). Перевіряємо паралельно, по
        PHOTO_CHECKS_AT_ONCE (ліміт — 4 запити на секунду); у місячний ліміт запити фото не рахуються, а фото
        лишаються в кеші для екрана сету. Не знайшли — застосунок одразу покаже заглушку і поставить картку нижче."""
        gate = asyncio.Semaphore(PHOTO_CHECKS_AT_ONCE)

        async def check(card_id: str) -> bool:
            async with gate:
                try:
                    return await self.image(card_id) is not None
                except AppError:
                    return True  # збій перевірки — лишаємо посилання; не вдасться завантажити — буде заглушка

        return list(await asyncio.gather(*(check(i) for i in card_ids)))

    async def get_price(self, card_id: str) -> PriceResponse:
        price = await self._prices.get_or_load(card_id, lambda: self._load_price(card_id))
        if price is None:
            raise NotFoundError(f"Картку {card_id} не знайдено")
        return price

    async def _load_price(self, card_id: str) -> PriceResponse | None:
        data = await self._client.pricing(card_id, PERIOD)
        return parse_cardsight_price(card_id, data) if data else None

    async def image(self, card_id: str) -> bytes | None:
        return await self._images.get_or_load(card_id, lambda: self._client.image(card_id))


def sports_number(raw: str | None) -> str | None:
    """Номер з фото → як у CardSight: '#271' → '271', 'No. 2' → '2', 'RA-VW' без змін."""
    if not raw:
        return None
    value = raw.strip().removeprefix("No.").strip().lstrip("#").strip()
    return value or None


def sports_rank(c: CsItem, name: str, number: str | None, reading: CardReading) -> tuple[int, ...]:
    """Менше — вище."""
    release = f"{c.get('releaseYear') or ''} {c.get('releaseName') or ''}".casefold()
    year = str(reading.year) if reading.year else None
    line = (reading.set_name or "").casefold().strip()
    product = str(c.get("releaseName") or "").casefold().strip()
    return (
        0 if str(c.get("name") or "").casefold().strip() == name.casefold() else 1,  # не спільна картка
        0 if number and str(c.get("number") or "").casefold() == number.casefold() else 1,
        0 if year and str(c.get("releaseYear") or "").startswith(year) else 1,  # '2023-24' для сезону 2023
        line_match(line, product, release),
        0 if str(c.get("setName") or "").casefold() == BASE_SET else 1,
    )


def line_match(line: str, product: str, release: str) -> int:
    """Лінійка з фото: точна назва (0) вище часткової (1) — «Allen & Ginter X» не те саме, що «Allen & Ginter»."""
    if not line:
        return 2
    if product and (product == line or release.strip() == line):
        return 0
    return 1 if line in release or (product and product in line) else 2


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

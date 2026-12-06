"""Каталоги TCG за категоріями (ADR-0014): Pokémon — TCGdex, One Piece / Magic / Yu-Gi-Oh! / Lorcana — JustTCG.

Ліміти безкоштовних ключів малі (JustTCG — 100 запитів на добу), а дані оновлюються раз на добу,
тому списки сетів, сторінки карток і ціни кешуємо щонайменше на добу.
"""

from datetime import UTC, datetime
from typing import Any

from app.core.cache import Cache, CacheFactory, memory_caches
from app.core.errors import NotFoundError
from app.domain.set_codes import set_code
from app.domain.valuation import pick_price
from app.integrations.justtcg import SOURCE as JUSTTCG
from app.integrations.justtcg import JtItem, JustTcgClient
from app.integrations.tcgdex import TcgdexClient
from app.schemas import CardBrief, CardReading, CatalogCandidate, PricePoint, PriceResponse, SetBrief, TcgCategory
from app.services.card_images import CardImage, CardImageProvider, ImageQuery, safely
from app.services.ports import CardPage
from app.services.pricing import TcgdexPriceProvider, card_image

TCGDEX = "TCGdex"
TCGDEX_PAGE = 100
SETS_KEY = "sets"

# Наша категорія → ID гри в JustTCG (GET /v1/games, 03.12.2026).
JUSTTCG_GAMES: dict[TcgCategory, str] = {
    "onepiece": "one-piece-card-game",
    "magic": "magic-the-gathering",
    "yugioh": "yugioh",
    "lorcana": "disney-lorcana",
}
# Від найкращого стану до найгіршого: ціну показуємо для найкращого, який є в джерелі.
CONDITIONS = ("Near Mint", "Lightly Played", "Moderately Played", "Heavily Played", "Damaged")
SEALED = "Sealed"
ENGLISH = "English"
# Скан: скільки карток просимо в JustTCG за запит (ліміт безкоштовного ключа — 20) і скільки показуємо,
# якщо номер не прочитався (тоді людина обирає за назвою сету).
SEARCH_LIMIT = 20
UNSURE_CANDIDATES = 10
# Номер у JustTCG: One Piece і Yu-Gi-Oh! — код, як надруковано (OP01-120, LOB-EN001);
# Magic і Lorcana — лише номер у сеті, без «/274» і нулів спереду (157).
CODE_NUMBERS: frozenset[TcgCategory] = frozenset({"onepiece", "yugioh"})


class TcgdexSetCatalog:
    """Pokémon. Застосунок поки бере сети з TCGdex напряму; ендпоінт — щоб контракт був однаковий для всіх категорій."""

    source = TCGDEX

    def __init__(
        self, tcgdex: TcgdexClient, ttl_seconds: float, max_entries: int, *, caches: CacheFactory = memory_caches
    ) -> None:
        self._tcgdex = tcgdex
        self._prices = TcgdexPriceProvider(tcgdex)
        self._sets: Cache[list[SetBrief]] = caches("pokemon:sets", list[SetBrief], ttl_seconds, 1)
        self._set: Cache[Any] = caches("pokemon:set", Any, ttl_seconds, max_entries)

    async def list_sets(self) -> list[SetBrief]:
        return await self._sets.get_or_load(SETS_KEY, self._load_sets)

    async def _load_sets(self) -> list[SetBrief]:
        sets = [tcgdex_set(s) for s in await self._tcgdex.list_sets() if s.get("id") and s.get("name")]
        return sets[::-1]  # TCGdex віддає від найстаріших; у застосунку — нові першими

    async def set_cards(self, set_id: str, offset: int = 0) -> CardPage:
        data = await self._set.get_or_load(set_id, lambda: self._tcgdex.get_set(set_id))
        if data is None:
            raise NotFoundError(f"Сет {set_id} не знайдено")
        cards = [
            CardBrief(
                id=c["id"],
                name=str(c.get("name") or c["id"]),
                category="pokemon",
                number=c.get("localId"),
                set_id=set_id,
                set_name=data.get("name"),
                image=card_image(c),
            )
            for c in data.get("cards") or []
            if isinstance(c, dict) and c.get("id")
        ]
        page = cards[offset : offset + TCGDEX_PAGE]
        return CardPage(page, offset + TCGDEX_PAGE if offset + TCGDEX_PAGE < len(cards) else None)

    async def get_price(self, card_id: str) -> PriceResponse:
        return await self._prices.get_price(card_id)


def tcgdex_set(s: dict[str, Any]) -> SetBrief:
    count = s.get("cardCount") or {}
    return SetBrief(
        id=s["id"],
        name=s["name"],
        category="pokemon",
        card_count=count.get("total") or count.get("official"),
        logo=f"{s['logo']}.webp" if s.get("logo") else None,
        code=str(s["id"]).upper(),  # як у застосунку для сетів без логотипа (MEP, MEE)
    )


class JustTcgCatalog:
    source = JUSTTCG

    def __init__(
        self,
        client: JustTcgClient,
        category: TcgCategory,
        page_size: int,
        ttl_seconds: float,
        max_entries: int,
        *,
        images: CardImageProvider | None = None,
        caches: CacheFactory = memory_caches,
    ) -> None:
        self._client = client
        self._images = images  # фото й обкладинки з іншого джерела (One Piece, Magic); JustTCG їх не дає
        self._category = category
        self._game = JUSTTCG_GAMES[category]
        self._page_size = page_size
        ns = f"justtcg:{category}"
        self._sets: Cache[list[SetBrief]] = caches(f"{ns}:sets", list[SetBrief], ttl_seconds, 1)
        self._pages: Cache[CardPage] = caches(f"{ns}:pages", CardPage, ttl_seconds, max_entries)
        self._prices: Cache[PriceResponse | None] = caches(
            f"{ns}:prices", PriceResponse | None, ttl_seconds, max_entries
        )
        self._search: Cache[list[CatalogCandidate]] = caches(
            f"{ns}:search", list[CatalogCandidate], ttl_seconds, max_entries
        )

    async def find_candidates(self, reading: CardReading, limit: int = 5) -> list[CatalogCandidate]:
        """Кандидати для скану: назва + номер, а якщо так нічого немає — лише назва. Кожен запит — з ліміту
        JustTCG (100 на добу), тому відповіді кешуємо, а ціни з них кладемо в кеш для екрана картки."""
        name = (reading.name_en or reading.name or "").strip()
        if not name:
            return []
        number = justtcg_number(self._category, reading.number)
        found: list[CatalogCandidate] = []
        if number:
            found = await self._search.get_or_load(f"{name}|{number}", lambda: self._load_search(name, number))
        if not found:
            found = await self._search.get_or_load(f"{name}|", lambda: self._load_search(name, None))
        ranked = sorted(found, key=lambda c: candidate_rank(c, name, number, reading.set_name))
        return ranked[: limit if number else max(limit, UNSURE_CANDIDATES)]

    async def _load_search(self, name: str, number: str | None) -> list[CatalogCandidate]:
        items = await self._client.search(self._game, name, number, SEARCH_LIMIT)
        items = [i for i in items if (i.get("uuid") or i.get("id")) and not is_sealed(i)]
        photos = await self._photos(items)
        out = []
        for item in items:
            price = with_photo(
                parse_justtcg_price(str(item.get("uuid") or item.get("id")), item, self._category), photos
            )
            self._prices.set(price.card_id, price)
            out.append(
                CatalogCandidate(
                    id=price.card_id,
                    category=self._category,
                    name=price.name,
                    number=price.number,
                    set_name=price.set_name,
                    image=price.image,
                )
            )
        return out

    async def list_sets(self) -> list[SetBrief]:
        sets = await self._sets.get_or_load(SETS_KEY, self._load_sets)
        if self._images is None:
            return sets
        no_covers: dict[str, str] = {}
        covers = await safely(f"{self._images.source} covers", self._images.covers(sets), no_covers)
        return [s.model_copy(update={"logo": covers[s.id]}) if s.id in covers else s for s in sets]

    async def _load_sets(self) -> list[SetBrief]:
        sets = [
            justtcg_set(s, self._category)
            for s in await self._client.sets(self._game)
            if s.get("id") and s.get("name") and s.get("cards_count")  # без карток — лише запечатані товари
        ]
        return sorted(sets, key=lambda s: s.release_date or "", reverse=True)

    async def set_cards(self, set_id: str, offset: int = 0) -> CardPage:
        return await self._pages.get_or_load(f"{set_id}:{offset}", lambda: self._load_page(set_id, offset))

    async def _load_page(self, set_id: str, offset: int) -> CardPage:
        items, has_more = await self._client.cards(self._game, set_id, offset, self._page_size)
        items = [i for i in items if (i.get("uuid") or i.get("id")) and not is_sealed(i)]
        photos = await self._photos(items)  # один запит до джерела фото на сторінку
        cards = []
        for item in items:
            price = with_photo(
                parse_justtcg_price(str(item.get("uuid") or item.get("id")), item, self._category), photos
            )
            self._prices.set(price.card_id, price)  # ціни приходять разом з карткою — екран картки без запиту
            point = pick_price(price, None)
            cards.append(
                CardBrief(
                    id=price.card_id,
                    name=price.name,
                    category=self._category,
                    number=item.get("number") if item.get("number") != "N/A" else None,
                    set_id=set_id,
                    set_name=price.set_name,
                    rarity=item.get("rarity"),
                    image=price.image,
                    price=point.market if point else None,
                )
            )
        return CardPage(cards, offset + self._page_size if has_more else None)

    async def get_price(self, card_id: str) -> PriceResponse:
        price = await self._prices.get_or_load(card_id, lambda: self._load_price(card_id))
        if price is None:
            raise NotFoundError(f"Картку {card_id} не знайдено")
        return price

    async def _load_price(self, card_id: str) -> PriceResponse | None:
        item = await self._client.card(card_id)
        if not item:
            return None
        return with_photo(parse_justtcg_price(card_id, item, self._category), await self._photos([item]))

    async def _photos(self, items: list[JtItem]) -> dict[str, CardImage]:
        if self._images is None or not items:
            return {}
        queries = [
            ImageQuery(
                card_id=str(i.get("uuid") or i.get("id")),
                name=str(i.get("name") or ""),
                number=i.get("number") if i.get("number") not in (None, "N/A") else None,
                set_name=i.get("set_name"),
                scryfall_id=i.get("scryfallId"),
            )
            for i in items
        ]
        nothing: dict[str, CardImage] = {}
        return await safely(f"{self._images.source} images", self._images.images(queries), nothing)


def justtcg_number(category: TcgCategory, raw: str | None) -> str | None:
    """Номер з фото → номер, як його зберігає JustTCG: 'OP01-120' → 'OP01-120', '157/274' → '157', '037' → '37'."""
    if not raw:
        return None
    value = raw.strip().lstrip("#").strip()
    if category in CODE_NUMBERS:
        return value.upper() or None
    local = value.split("/")[0].strip()
    return local.lstrip("0") or (local and "0") or None


def same_text(a: str | None, b: str | None) -> bool:
    """Назви збігаються без регістру, або одна містить іншу (сет 'Romance Dawn' і 'OP01: Romance Dawn')."""
    if not a or not b:
        return False
    x, y = a.casefold().strip(), b.casefold().strip()
    return x == y or x in y or y in x


def candidate_rank(c: CatalogCandidate, name: str, number: str | None, set_name: str | None) -> tuple[int, int, int]:
    """Менше — вище: той самий номер, той самий сет, точна назва (без «(Parallel)», «(Reprint)» тощо)."""
    return (
        0 if number and c.number and c.number.upper() == number.upper() else 1,
        0 if same_text(c.set_name, set_name) else 1,
        0 if c.name.casefold() == name.casefold() else 1,
    )


def with_photo(price: PriceResponse, photos: dict[str, CardImage]) -> PriceResponse:
    photo = photos.get(price.card_id)
    return price.model_copy(update={"image": photo.url, "image_source": photo.source}) if photo else price


def justtcg_set(s: dict[str, Any], category: TcgCategory) -> SetBrief:
    released = str(s.get("release_date") or "")[:10] or None
    return SetBrief(
        id=s["id"],
        name=s["name"],
        category=category,
        release_date=released,
        year=released[:4] if released else None,
        card_count=s.get("cards_count"),
        code=set_code(s["name"]),  # у JustTCG немає ні логотипів сетів, ні фото карток
    )


def is_sealed(item: JtItem) -> bool:
    variants = [v for v in item.get("variants") or [] if isinstance(v, dict)]
    return bool(variants) and all(v.get("condition") == SEALED for v in variants)


def parse_justtcg_price(card_id: str, item: JtItem, category: TcgCategory) -> PriceResponse:
    variants = [v for v in item.get("variants") or [] if isinstance(v, dict) and v.get("price")]
    english = [v for v in variants if v.get("language") in (None, ENGLISH)]
    variants = english or variants
    condition = next((c for c in CONDITIONS if any(v.get("condition") == c for v in variants)), None)
    points: list[PricePoint] = []
    seen: set[str] = set()
    for v in variants:
        printing = str(v.get("printing") or "normal").lower()
        if v.get("condition") != condition or printing in seen:
            continue
        seen.add(printing)
        points.append(
            PricePoint(
                source=JUSTTCG,
                currency="USD",
                low=v.get("minPrice30d"),
                market=v.get("price"),
                high=v.get("maxPrice30d"),
                updated=from_timestamp(v.get("lastUpdated")),
                variant=printing,
            )
        )
    notes = [f"Ціни raw для стану {condition}, USD ({JUSTTCG})." if points else "У JustTCG немає ціни цієї картки."]
    notes.append("Ціни з грейдом (PSA 9/10) для цієї гри не підключені.")
    return PriceResponse(
        card_id=card_id,
        category=category,
        name=item.get("name") or card_id,
        number=item.get("number") if item.get("number") not in (None, "N/A") else None,
        set_name=item.get("set_name"),
        raw=points,
        notes=notes,
    )


def from_timestamp(value: Any) -> str | None:
    if not isinstance(value, int | float) or value <= 0:
        return None
    return datetime.fromtimestamp(value, UTC).isoformat(timespec="seconds")

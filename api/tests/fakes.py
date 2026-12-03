"""Прості фейки замість зовнішніх сервісів. Реалізують ті самі протоколи, що й справжні адаптери."""

from dataclasses import dataclass, field

from app.core.errors import AppError, NotFoundError, UpstreamError
from app.schemas import CardBrief, CardReading, CatalogCandidate, PricePoint, PriceResponse, SetBrief, TcgCategory
from app.services.ports import CardPage, GradedPrices, Recognition


def price(card_id: str, name: str, *points: PricePoint, set_name: str | None = None) -> PriceResponse:
    return PriceResponse(card_id=card_id, name=name, set_name=set_name, raw=list(points))


def usd(market: float, variant: str = "holofoil") -> PricePoint:
    return PricePoint(source="TCGplayer (via TCGdex)", currency="USD", market=market, variant=variant)


def eur(market: float) -> PricePoint:
    return PricePoint(source="Cardmarket (via TCGdex)", currency="EUR", market=market, variant="normal")


CATALOG = {
    "base1-4": price("base1-4", "Charizard", usd(1000.0), eur(400.0), set_name="Base Set"),
    "sv1-1": price("sv1-1", "Pineco", usd(0.1, "normal"), usd(0.5, "reverseHolofoil"), set_name="Scarlet & Violet"),
    "eur-only": price("eur-only", "Euro Card", eur(5.0)),
}


@dataclass
class FakePrices:
    prices: dict[str, PriceResponse] = field(default_factory=lambda: dict(CATALOG))
    broken: set[str] = field(default_factory=set)
    calls: list[str] = field(default_factory=list)

    async def get_price(self, card_id: str) -> PriceResponse:
        self.calls.append(card_id)
        if card_id in self.broken:
            raise AppError("джерело недоступне", status_code=502)
        if card_id not in self.prices:
            raise NotFoundError(f"Картку {card_id} не знайдено")
        return self.prices[card_id]


@dataclass
class FakeRecognizer:
    reading: CardReading = field(
        default_factory=lambda: CardReading(category="pokemon", name="Pikachu", number="58/102", confidence=0.9)
    )
    input_tokens: int = 1500
    output_tokens: int = 200
    error: AppError | None = None
    mock: bool = False

    async def recognize(self, image: bytes, media_type: str) -> Recognition:
        if self.error:
            raise self.error
        return Recognition(
            reading=self.reading,
            model="claude-test",
            input_tokens=self.input_tokens,
            output_tokens=self.output_tokens,
            mock=self.mock,
        )


@dataclass
class FakeCatalog:
    candidates: list[CatalogCandidate] = field(
        default_factory=lambda: [CatalogCandidate(id="base1-58", name="Pikachu", number="58")]
    )
    error: AppError | None = None

    async def find_candidates(self, reading: CardReading, limit: int = 5) -> list[CatalogCandidate]:
        if self.error:
            raise self.error
        return self.candidates[:limit]


@dataclass
class FakeGradedPrices:
    """Фейк PokemonPriceTracker: ціни PSA за card_id; broken — джерело «впало»."""

    prices: dict[str, GradedPrices] = field(
        default_factory=lambda: {
            "base1-4": GradedPrices(
                prices={"PSA 9": 2560.0, "PSA 10": 7273.13},
                source="PokemonPriceTracker",
                updated="2026-12-03T00:18:45.058Z",
                low_confidence=("PSA 10",),
            )
        }
    )
    broken: bool = False
    calls: list[str] = field(default_factory=list)

    async def get_graded(self, card_id: str, name: str, set_name: str | None) -> GradedPrices | None:
        self.calls.append(card_id)
        if self.broken:
            raise AppError("джерело недоступне", status_code=502)
        return self.prices.get(card_id)


JPEG = b"\xff\xd8\xff\xe0fake-jpeg"


@dataclass
class FakeSetCatalog:
    """Каталог категорії (TCGdex / JustTCG / CardSight). broken — джерело «впало»."""

    category: TcgCategory
    source: str
    sets: list[SetBrief]
    cards: dict[str, list[CardBrief]]
    prices: dict[str, PriceResponse]
    page_size: int = 2
    broken: bool = False
    images: dict[str, bytes] = field(default_factory=dict)
    calls: list[str] = field(default_factory=list)

    def _check(self, call: str) -> None:
        self.calls.append(call)
        if self.broken:
            raise UpstreamError(f"{self.source} недоступний, спробуй пізніше")

    async def list_sets(self) -> list[SetBrief]:
        self._check("sets")
        return self.sets

    async def set_cards(self, set_id: str, offset: int = 0) -> CardPage:
        self._check(f"cards:{set_id}:{offset}")
        if set_id not in self.cards:
            raise NotFoundError(f"Сет {set_id} не знайдено")
        cards = self.cards[set_id]
        end = offset + self.page_size
        return CardPage(cards[offset:end], end if end < len(cards) else None)

    async def get_price(self, card_id: str) -> PriceResponse:
        self._check(f"price:{card_id}")
        if card_id not in self.prices:
            raise NotFoundError(f"Картку {card_id} не знайдено")
        return self.prices[card_id]

    async def image(self, card_id: str) -> bytes | None:
        self._check(f"image:{card_id}")
        return self.images.get(card_id)

    @classmethod
    def pokemon(cls) -> "FakeSetCatalog":
        return cls(
            category="pokemon",
            source="TCGdex",
            sets=[SetBrief(id="base1", name="Base Set", category="pokemon", card_count=102, code="BASE1")],
            cards={"base1": [CardBrief(id="base1-4", name="Charizard", category="pokemon", set_id="base1")]},
            prices={"base1-4": CATALOG["base1-4"]},
        )

    @classmethod
    def onepiece(cls) -> "FakeSetCatalog":
        shanks = PriceResponse(
            card_id="op-shanks",
            category="onepiece",
            name="Shanks",
            set_name="Romance Dawn",
            raw=[PricePoint(source="JustTCG", currency="USD", market=3998.74, variant="foil")],
            notes=["Ціни з грейдом (PSA 9/10) для цієї гри не підключені."],
        )
        cards = [
            CardBrief(id=f"op-{i}", name=f"Card {i}", category="onepiece", set_id="op01", price=float(i))
            for i in range(1, 4)
        ]
        return cls(
            category="onepiece",
            source="JustTCG",
            sets=[
                SetBrief(id="op01", name="Romance Dawn", category="onepiece", release_date="2022-12-02", code="OP01")
            ],
            cards={"op01": cards},
            prices={"op-shanks": shanks},
        )

    @classmethod
    def sports(cls) -> "FakeSetCatalog":
        wemby = PriceResponse(
            card_id="wemby-2",
            category="sports",
            name="Victor Wembanyama",
            set_name="2023 Panini Prizm Draft Picks",
            image="/images/sports/wemby-2",
            raw=[PricePoint(source="CardSight AI (eBay)", currency="USD", market=16.25, variant="base")],
            graded={"PSA 9": 60.0, "PSA 10": 106.63},
            graded_source="CardSight AI",
            notes=["PSA 10 / PSA 9: медіана продажів eBay за 90 днів (CardSight AI), USD."],
        )
        no_graded = wemby.model_copy(update={"card_id": "conner-1", "name": "James Conner", "graded": None})
        return cls(
            category="sports",
            source="CardSight AI",
            sets=[
                SetBrief(
                    id="prizm-dp-2023",
                    name="Panini Prizm Draft Picks",
                    category="sports",
                    series="Basketball",
                    code="PRIZM DRAFT",
                )
            ],
            cards={"prizm-dp-2023": [CardBrief(id="wemby-2", name="Victor Wembanyama", category="sports", set_id="x")]},
            prices={"wemby-2": wemby, "conner-1": no_graded},
            images={"wemby-2": JPEG, "not-an-image": b"<html>"},
        )

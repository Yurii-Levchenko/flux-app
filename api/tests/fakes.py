"""Прості фейки замість зовнішніх сервісів. Реалізують ті самі протоколи, що й справжні адаптери."""

from dataclasses import dataclass, field

from app.core.errors import AppError, NotFoundError
from app.schemas import CardReading, CatalogCandidate, PricePoint, PriceResponse
from app.services.ports import GradedPrices, Recognition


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

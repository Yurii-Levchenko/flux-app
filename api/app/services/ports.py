"""Абстракції, від яких залежать сервіси (принцип інверсії залежностей).

Сервіс скану не знає, що за розпізнаванням стоїть Claude, а за каталогом — TCGdex.
Тому їх можна замінити (інша модель, каталог спортивних карток, Redis-кеш) без змін у сервісах,
а в тестах — підставити прості фейки.
"""

from dataclasses import dataclass
from typing import Protocol

from app.schemas import CardBrief, CardReading, CatalogCandidate, PriceResponse, SetBrief


@dataclass(frozen=True)
class Recognition:
    reading: CardReading
    model: str
    input_tokens: int
    output_tokens: int
    mock: bool = False


class CardRecognizer(Protocol):
    async def recognize(self, image: bytes, media_type: str) -> Recognition: ...


class CardCatalog(Protocol):
    async def find_candidates(self, reading: CardReading, limit: int = 5) -> list[CatalogCandidate]: ...


class PriceProvider(Protocol):
    async def get_price(self, card_id: str) -> PriceResponse:
        """Ціни картки. NotFoundError — картки немає; UpstreamError — джерело недоступне."""
        ...


@dataclass(frozen=True)
class GradedPrices:
    """Ціни грейдованої картки, USD. Ключі — «PSA 9», «PSA 10»."""

    prices: dict[str, float]
    source: str
    updated: str | None = None
    # Грейди, де оцінка спирається на мало продажів (показуємо застереження).
    low_confidence: tuple[str, ...] = ()


class GradedPriceProvider(Protocol):
    async def get_graded(self, card_id: str, name: str, set_name: str | None) -> GradedPrices | None:
        """None — для картки немає цін з грейдом. UpstreamError — джерело недоступне."""
        ...


@dataclass(frozen=True)
class CardPage:
    cards: list[CardBrief]
    next_offset: int | None = None


class SetCatalog(Protocol):
    """Каталог однієї категорії (ADR-0014): TCGdex — Pokémon, JustTCG — One Piece / Magic / Yu-Gi-Oh! / Lorcana,
    CardSight AI — спорт. NotFoundError — сету чи картки немає; UpstreamError — джерело недоступне."""

    source: str

    async def list_sets(self) -> list[SetBrief]: ...

    async def set_cards(self, set_id: str, offset: int = 0) -> CardPage: ...

    async def get_price(self, card_id: str) -> PriceResponse: ...


class AuthAdmin(Protocol):
    """Сервіс входу (Supabase Auth): видалити обліковий запис разом з email і паролем."""

    async def delete_user(self, user_id: str) -> None: ...

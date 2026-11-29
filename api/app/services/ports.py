"""Абстракції, від яких залежать сервіси (принцип інверсії залежностей).

Сервіс скану не знає, що за розпізнаванням стоїть Claude, а за каталогом — TCGdex.
Тому їх можна замінити (інша модель, каталог спортивних карток, Redis-кеш) без змін у сервісах,
а в тестах — підставити прості фейки.
"""

from dataclasses import dataclass
from typing import Protocol

from app.schemas import CardReading, CatalogCandidate, PriceResponse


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

"""Тестовий режим скану: без Claude і без мережі. Вмикається MOCK_MODE=true або відсутністю ключа."""

from app.schemas import CardReading, CatalogCandidate
from app.services.ports import Recognition

MOCK_READING = CardReading(
    category="pokemon",
    name="Charizard",
    set_name="Base Set",
    number="4/102",
    language="en",
    year=1999,
    variant="holo",
    confidence=0.93,
)
MOCK_CANDIDATES = (
    CatalogCandidate(
        id="base1-4",
        name="Charizard",
        number="4",
        set_name="Base Set",
        image="https://assets.tcgdex.net/en/base/base1/4/high.webp",
    ),
)


class MockRecognizer:
    async def recognize(self, image: bytes, media_type: str) -> Recognition:  # noqa: ARG002 — сигнатура протоколу
        return Recognition(reading=MOCK_READING, model="mock", input_tokens=0, output_tokens=0, mock=True)


class StaticCatalog:
    """Каталог для тестового режиму: завжди повертає Charizard з Base Set."""

    async def find_candidates(self, reading: CardReading, limit: int = 5) -> list[CatalogCandidate]:  # noqa: ARG002
        return [c.model_copy() for c in MOCK_CANDIDATES[:limit]]

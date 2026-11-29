"""Пошук кандидатів у каталозі за тим, що прочитала модель. Pokémon — TCGdex; спорт — поки немає."""

import asyncio

from app.integrations.tcgdex import TcgdexClient
from app.schemas import CardReading, CatalogCandidate
from app.services.pricing import card_image

# Скільки сирих результатів беремо з пошуку на один кандидат у відповіді (з запасом для ранжування).
SEARCH_OVERFETCH = 3
# Скільки карток одночасно догружаємо, щоб дізнатися назву сету (ввічливо до TCGdex).
DETAILS_CONCURRENCY = 5


class TcgdexCatalog:
    def __init__(self, tcgdex: TcgdexClient) -> None:
        self._tcgdex = tcgdex

    async def find_candidates(self, reading: CardReading, limit: int = 5) -> list[CatalogCandidate]:
        if reading.category != "pokemon" or not reading.name:
            return []

        local_id = local_number(reading.number)
        items = await self._tcgdex.search(reading.name, local_id)
        if not items and local_id:
            # Номер міг бути прочитаний неточно — шукаємо лише за назвою.
            items = await self._tcgdex.search(reading.name)

        candidates = [
            CatalogCandidate(id=i["id"], name=i["name"], number=i.get("localId"), image=card_image(i))
            for i in items[: limit * SEARCH_OVERFETCH]
        ]
        if reading.set_name:
            await self._attach_set_names(candidates[: limit * 2])
            candidates.sort(key=lambda c: set_match_rank(c.set_name, reading.set_name))
        return candidates[:limit]

    async def _attach_set_names(self, candidates: list[CatalogCandidate]) -> None:
        semaphore = asyncio.Semaphore(DETAILS_CONCURRENCY)

        async def attach(c: CatalogCandidate) -> None:
            async with semaphore:
                card = await self._tcgdex.get_card(c.id)
            c.set_name = (card.get("set") or {}).get("name") if card else None

        await asyncio.gather(*(attach(c) for c in candidates))


def local_number(number: str | None) -> str | None:
    """'4/102' → '4', '025' → '025', '' → None."""
    if not number:
        return None
    return number.split("/")[0].strip() or None


def set_match_rank(got: str | None, wanted: str | None) -> int:
    """0 — точний збіг назви сету, 1 — часткове входження, 2 — немає збігу."""
    g = (got or "").strip().lower()
    w = (wanted or "").strip().lower()
    if not g or not w:
        return 2
    if g == w:
        return 0
    return 1 if w in g else 2

"""Кандидати для скану з каталогу тієї гри, яку прочитала модель (ADR-0014).

Pokémon — TCGdex (англійський і японський каталоги); One Piece, Magic, Yu-Gi-Oh!, Lorcana — JustTCG;
спорт — CardSight AI. Категорії без ключа джерела або «other» — без кандидатів: застосунок запропонує пошук.
"""

from collections.abc import Mapping

from app.schemas import CardReading, CatalogCandidate, TcgCategory
from app.services.ports import CardCatalog


class ScanCatalog:
    def __init__(self, pokemon: CardCatalog, others: Mapping[TcgCategory, CardCatalog]) -> None:
        self._pokemon = pokemon
        self._others = dict(others)

    async def find_candidates(self, reading: CardReading, limit: int = 5) -> list[CatalogCandidate]:
        if reading.category == "pokemon":
            return await self._pokemon.find_candidates(reading, limit)
        catalog = self._others.get(reading.category) if reading.category != "other" else None
        return await catalog.find_candidates(reading, limit) if catalog else []

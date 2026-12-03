"""Сети й картки за категоріями (GET /sets, GET /sets/{id}/cards). Яке джерело за якою категорією — ADR-0014."""

from collections.abc import Mapping

from app.core.errors import ServiceUnavailableError
from app.schemas import SetCardsResponse, SetsResponse, TcgCategory
from app.services.ports import SetCatalog

SOURCE_NOT_CONFIGURED_CODE = "source_not_configured"
CATEGORY_LABELS: dict[TcgCategory, str] = {
    "pokemon": "Pokémon",
    "onepiece": "One Piece",
    "magic": "Magic: The Gathering",
    "yugioh": "Yu-Gi-Oh!",
    "lorcana": "Lorcana",
    "sports": "Спортивні картки",
}


def require_catalog(catalogs: Mapping[TcgCategory, SetCatalog], category: TcgCategory) -> SetCatalog:
    """Каталог категорії. Немає ключа джерела — 503 з кодом source_not_configured (застосунок покаже пояснення)."""
    catalog = catalogs.get(category)
    if catalog is None:
        raise ServiceUnavailableError(
            f"Каталог «{CATEGORY_LABELS[category]}» зараз недоступний: джерело даних не налаштоване.",
            code=SOURCE_NOT_CONFIGURED_CODE,
        )
    return catalog


class SetsService:
    def __init__(self, catalogs: Mapping[TcgCategory, SetCatalog]) -> None:
        self._catalogs = catalogs

    async def list_sets(self, category: TcgCategory) -> SetsResponse:
        catalog = require_catalog(self._catalogs, category)
        return SetsResponse(category=category, source=catalog.source, sets=await catalog.list_sets())

    async def set_cards(self, category: TcgCategory, set_id: str, offset: int = 0) -> SetCardsResponse:
        catalog = require_catalog(self._catalogs, category)
        page = await catalog.set_cards(set_id, offset)
        return SetCardsResponse(
            category=category,
            source=catalog.source,
            set_id=set_id,
            cards=page.cards,
            offset=offset,
            next_offset=page.next_offset,
        )

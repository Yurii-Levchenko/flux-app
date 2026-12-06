"""Фото картки з іншого випуску того самого арту — для японських перевидань без фото в TCGdex.

Приклад: увесь сет M2a «MEGAドリームex» у TCGdex без фото, а його リーリエのピッピex (060/193) — перевидання
SV9 «バトルパートナーズ» 033 з тим самим артом. Той самий арт = та сама назва, ілюстратор, рідкість і HP;
без збігу всіх чотирьох фото не підставляємо (інший арт гірший за заглушку).
"""

import logging

from app.core.cache import Cache
from app.core.errors import UpstreamError
from app.integrations.tcgdex import Card, TcgdexClient
from app.services.pricing import card_image

log = logging.getLogger("flux.card_art")

ART_FIELDS = ("illustrator", "rarity", "hp")
MAX_LOOKUPS = 8  # скільки карток з такою назвою перевіряємо (кожна — запит, але з кешем)

SameArt = tuple[str, str] | None  # (URL фото, підпис джерела) або None


class SameArtImages:
    def __init__(self, tcgdex: TcgdexClient, cache: Cache[SameArt]) -> None:
        self._tcgdex = tcgdex
        self._cache = cache

    async def find(self, card: Card) -> SameArt:
        """(фото, «TCGdex (SV9 #033)») для картки без фото; None — не знайшли або в картки є фото."""
        if card.get("image") or not card.get("name") or not card.get("id"):
            return None
        if any(card.get(f) in (None, "") for f in ART_FIELDS):
            return None  # без ілюстратора, рідкості чи HP «той самий арт» не довести
        try:
            # Збій джерела не кешуємо (loader кидає виняток) — наступний запит спробує знову.
            return await self._cache.get_or_load(str(card["id"]), lambda: self._lookup(card))
        except UpstreamError:
            log.warning("same-art lookup failed for %s", card["id"], exc_info=True)
            return None

    async def for_card(self, card_id: str) -> SameArt:
        """Те саме, що find, але за id японської картки (сітка сету знає лише id і назву)."""
        try:
            card = await self._tcgdex.get_card(card_id)
        except UpstreamError:
            log.warning("same-art card fetch failed for %s", card_id, exc_info=True)
            return None
        return await self.find(card) if card else None

    async def _lookup(self, card: Card) -> SameArt:
        found = await self._tcgdex.search(str(card["name"]))
        for brief in [c for c in found if c.get("image") and c.get("id") != card["id"]][:MAX_LOOKUPS]:
            other = await self._tcgdex.get_card(str(brief["id"]))
            if other and other.get("name") == card["name"] and all(other.get(f) == card.get(f) for f in ART_FIELDS):
                image = card_image(other)
                if image:
                    return image, f"TCGdex ({set_id(other)} #{other.get('localId', '')})"
        return None


def set_id(card: Card) -> str:
    return str((card.get("set") or {}).get("id") or str(card.get("id", "")).rsplit("-", 1)[0])

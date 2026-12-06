"""Фото картки з іншого випуску того самого арту — для карток без фото в TCGdex (англійських і японських).

Приклад: увесь сет M2a «MEGAドリームex» у TCGdex без фото, а його リーリエのピッピex (060/193) — перевидання
SV9 «バトルパートナーズ» 033 з тим самим артом. Шукаємо так:
1. Та сама мова, та сама назва (перевидання в трейнер-кітах, промо, «MEGAドリームex» тощо).
2. Інша мова, той самий покемон (dexId): англійська й японська версії однієї картки мають однаковий арт
   (напр. M2a-060 ↔ sv09-056).
Той самий арт = ілюстратор, HP, категорія і стадія збігаються, а рідкість — якщо вона відома в обох.
Без ілюстратора фото не підставляємо: інший арт гірший за заглушку.
"""

import logging
from collections.abc import Mapping
from typing import Literal

from app.core.cache import Cache
from app.core.errors import UpstreamError
from app.integrations.tcgdex import Card, TcgdexClient
from app.services.pricing import card_image

log = logging.getLogger("flux.card_art")

Lang = Literal["en", "ja"]
MAX_LOOKUPS = 8  # скільки кандидатів перевіряємо на крок (кожен — запит, але з кешем)

SameArt = tuple[str, str] | None  # (URL фото, підпис джерела) або None


class SameArtImages:
    def __init__(self, clients: Mapping[Lang, TcgdexClient], cache: Cache[SameArt]) -> None:
        self._clients = clients
        self._cache = cache

    async def find(self, card: Card, lang: Lang = "ja") -> SameArt:
        """(фото, «TCGdex (SV9 #033)») для картки без фото; None — не знайшли або в картки є фото."""
        if card.get("image") or not card.get("name") or not card.get("id") or not known(card.get("illustrator")):
            return None
        try:
            # Збій джерела не кешуємо (loader кидає виняток) — наступний запит спробує знову.
            return await self._cache.get_or_load(f"{lang}:{card['id']}", lambda: self._lookup(card, lang))
        except UpstreamError:
            log.warning("same-art lookup failed for %s", card["id"], exc_info=True)
            return None

    async def for_card(self, card_id: str, lang: Lang = "ja") -> SameArt:
        """Те саме, що find, але за id картки (сітка сету знає лише id і назву)."""
        client = self._clients.get(lang)
        if client is None:
            return None
        try:
            card = await client.get_card(card_id)
        except UpstreamError:
            log.warning("same-art card fetch failed for %s", card_id, exc_info=True)
            return None
        return await self.find(card, lang) if card else None

    async def _lookup(self, card: Card, lang: Lang) -> SameArt:
        same = self._clients.get(lang)
        if same and (found := await self._first_match(same, card, await same.search(str(card["name"])), True)):
            return found
        dex = card.get("dexId") or []
        other_lang: Lang = "en" if lang == "ja" else "ja"
        other = self._clients.get(other_lang)
        if other is None or not isinstance(dex, list) or len(dex) != 1:
            return None  # тренери й енергії без dexId — лише за назвою в тій самій мові
        hp = card.get("hp")
        briefs = await other.find_pokemon(int(dex[0]), str(card["illustrator"]), int(hp) if hp else None)
        return await self._first_match(other, card, briefs, False)

    async def _first_match(self, client: TcgdexClient, card: Card, briefs: list[Card], same_name: bool) -> SameArt:
        for brief in [c for c in briefs if c.get("image") and c.get("id") != card["id"]][:MAX_LOOKUPS]:
            other = await client.get_card(str(brief["id"]))
            if not other or (same_name and other.get("name") != card["name"]) or not same_art(card, other):
                continue
            if image := card_image(other):
                return image, f"TCGdex ({set_id(other)} #{other.get('localId', '')})"
        return None


def known(value: object) -> bool:
    return value not in (None, "", "None")


def same_art(a: Card, b: Card) -> bool:
    if str(a.get("illustrator", "")).casefold() != str(b.get("illustrator", "")).casefold():
        return False
    if any(a.get(f) != b.get(f) for f in ("hp", "category", "stage")):
        return False
    return not (known(a.get("rarity")) and known(b.get("rarity")) and a.get("rarity") != b.get("rarity"))


def set_id(card: Card) -> str:
    return str((card.get("set") or {}).get("id") or str(card.get("id", "")).rsplit("-", 1)[0])

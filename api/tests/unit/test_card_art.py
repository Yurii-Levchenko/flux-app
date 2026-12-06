from typing import Any

import pytest

from app.core.cache import TTLCache
from app.core.errors import UpstreamError
from app.schemas import CardReading, CatalogCandidate
from app.services.card_art import SameArt, SameArtImages, set_id
from app.services.catalog import TcgdexCatalog
from app.services.pricing import TcgdexPriceProvider

pytestmark = pytest.mark.anyio

ART = {
    "name": "リーリエのピッピex",
    "illustrator": "5ban Graphics",
    "rarity": "Double rare",
    "hp": 190,
    "dexId": [35],
    "category": "Pokemon",
    "stage": "Basic",
}
REPRINT = {**ART, "id": "M2a-060", "localId": "060", "set": {"id": "M2a"}, "pricing": {"cardmarket": {"trend": 0.26}}}
ORIGINAL = {**ART, "id": "SV9-033", "localId": "033", "set": {"id": "SV9"}, "image": "https://assets/ja/SV9/033"}
OTHER_ART = {
    **ART,
    "id": "SV9-126",
    "localId": "126",
    "illustrator": "Susumu Maeya",
    "image": "https://assets/ja/SV9/126",
}


class FakeTcgdex:
    def __init__(self, cards: list[dict[str, Any]], broken: bool = False) -> None:
        self.cards = {c["id"]: c for c in cards}
        self.broken = broken
        self.searches = 0

    async def search(self, name: str, local_id: str | None = None, hp: int | None = None) -> list[dict[str, Any]]:
        self.searches += 1
        if self.broken:
            raise UpstreamError("down")
        return [c for c in self.cards.values() if c["name"] == name]

    async def find_pokemon(self, dex_id: int, illustrator: str, hp: int | None = None) -> list[dict[str, Any]]:
        self.searches += 1
        if self.broken:
            raise UpstreamError("down")
        return [
            c
            for c in self.cards.values()
            if dex_id in (c.get("dexId") or [])
            and c.get("illustrator", "").casefold() == illustrator.casefold()
            and (hp is None or c.get("hp") == hp)
        ]

    async def get_card(self, card_id: str) -> dict[str, Any] | None:
        if self.broken:
            raise UpstreamError("down")
        return self.cards.get(card_id)


def art(fake: FakeTcgdex, english: FakeTcgdex | None = None) -> SameArtImages:
    cache: TTLCache[SameArt] = TTLCache(600, 100)
    return SameArtImages({"ja": fake, "en": english or FakeTcgdex([])}, cache)  # type: ignore[dict-item]


async def test_finds_same_art_in_other_printing() -> None:
    fake = FakeTcgdex([REPRINT, OTHER_ART, ORIGINAL])
    images = art(fake)
    assert await images.find(REPRINT) == ("https://assets/ja/SV9/033/high.webp", "TCGdex (SV9 #033)")
    await images.find(REPRINT)
    assert fake.searches == 1  # кеш


async def test_no_match_without_same_illustrator() -> None:
    assert await art(FakeTcgdex([REPRINT, OTHER_ART])).find(REPRINT) is None


async def test_skips_cards_with_photo_or_missing_fields() -> None:
    images = art(FakeTcgdex([ORIGINAL]))
    assert await images.find(ORIGINAL) is None
    assert await images.find({**REPRINT, "illustrator": None}) is None
    assert await images.find({"id": "x"}) is None


async def test_source_down_is_not_cached() -> None:
    fake = FakeTcgdex([REPRINT, ORIGINAL], broken=True)
    images = art(fake)
    assert await images.find(REPRINT) is None
    fake.broken = False
    assert await images.find(REPRINT) is not None


def test_set_id_fallback() -> None:
    assert set_id({"id": "SV9-033"}) == "SV9"


async def test_price_of_reprint_gets_same_art_photo() -> None:
    fake = FakeTcgdex([REPRINT, ORIGINAL])
    english = FakeTcgdex([])
    provider = TcgdexPriceProvider(english, fake, 1.16, art(fake))  # type: ignore[arg-type]
    price = await provider.get_price("M2a-060")
    assert price.lang == "ja"
    assert price.image == "https://assets/ja/SV9/033/high.webp"
    assert price.image_source == "TCGdex (SV9 #033)"


async def test_scan_candidates_get_same_art_photo() -> None:
    fake = FakeTcgdex([REPRINT, ORIGINAL])
    ja = TcgdexCatalog(fake, lang="ja", same_art=art(fake))  # type: ignore[arg-type]
    got = await ja.with_same_art(
        [
            CatalogCandidate(id="M2a-060", lang="ja", name=ART["name"]),
            CatalogCandidate(id="SV9-033", lang="ja", name=ART["name"], image="kept"),
        ]
    )
    assert [c.image for c in got] == ["https://assets/ja/SV9/033/high.webp", "kept"]


async def test_candidates_unchanged_without_same_art_or_when_source_down() -> None:
    fake = FakeTcgdex([REPRINT, ORIGINAL], broken=True)
    cands = [CatalogCandidate(id="M2a-060", lang="ja", name=ART["name"])]
    assert await TcgdexCatalog(fake, lang="ja").with_same_art(cands) == cands  # type: ignore[arg-type]
    with_art = TcgdexCatalog(fake, lang="ja", same_art=art(fake))  # type: ignore[arg-type]
    assert (await with_art.with_same_art(cands))[0].image is None


async def test_japanese_scan_uses_same_art() -> None:
    fake = FakeTcgdex([REPRINT, ORIGINAL])
    ja = TcgdexCatalog(fake, lang="ja", same_art=art(fake))  # type: ignore[arg-type]
    catalog = TcgdexCatalog(FakeTcgdex([]), japanese=ja)  # type: ignore[arg-type]

    async def no_sets() -> list[dict[str, Any]]:
        return []

    ja._all_sets = no_sets  # type: ignore[method-assign]
    found = await catalog.find_candidates(
        CardReading(category="pokemon", name=ART["name"], number="060/193", confidence=0.9)
    )
    assert found[0].id == "M2a-060"
    assert found[0].image == "https://assets/ja/SV9/033/high.webp"


async def test_for_card_by_id() -> None:
    fake = FakeTcgdex([REPRINT, ORIGINAL])
    images = art(fake)
    assert await images.for_card("M2a-060") == ("https://assets/ja/SV9/033/high.webp", "TCGdex (SV9 #033)")
    assert await images.for_card("nope-1") is None
    assert await art(FakeTcgdex([REPRINT], broken=True)).for_card("M2a-060") is None


ENGLISH = {
    **ART,
    "name": "Lillie's Clefairy ex",
    "id": "sv09-056",
    "localId": "056",
    "set": {"id": "sv09"},
    "illustrator": "5ban graphics",
    "image": "https://assets/en/sv09/056",
}


async def test_finds_same_art_in_other_language() -> None:
    images = art(FakeTcgdex([REPRINT]), FakeTcgdex([ENGLISH]))
    assert await images.find(REPRINT) == ("https://assets/en/sv09/056/high.webp", "TCGdex (sv09 #056)")


async def test_english_card_finds_japanese_art() -> None:
    no_photo = {**ENGLISH, "id": "svp-999", "image": None, "rarity": "None"}
    images = art(FakeTcgdex([ORIGINAL]), FakeTcgdex([no_photo]))
    assert await images.for_card("svp-999", "en") == ("https://assets/ja/SV9/033/high.webp", "TCGdex (SV9 #033)")


async def test_other_language_needs_same_stage_and_rarity() -> None:
    evolved = {**ENGLISH, "stage": "Stage1"}
    rarer = {**ENGLISH, "id": "sv09-180", "rarity": "Special illustration rare"}
    assert await art(FakeTcgdex([REPRINT]), FakeTcgdex([evolved, rarer])).find(REPRINT) is None


async def test_trainer_without_dex_id_uses_same_language_only() -> None:
    trainer = {**REPRINT, "dexId": None, "hp": None, "category": "Trainer", "stage": None}
    original = {**ORIGINAL, "dexId": None, "hp": None, "category": "Trainer", "stage": None}
    assert await art(FakeTcgdex([trainer])).find(trainer) is None
    assert await art(FakeTcgdex([trainer, original])).find(trainer) is not None


async def test_unknown_language_client() -> None:
    images = SameArtImages({"ja": FakeTcgdex([REPRINT, ORIGINAL])}, TTLCache(600, 100))  # type: ignore[dict-item]
    assert await images.for_card("sv09-056", "en") is None
    assert await images.find(REPRINT) is not None
    assert await images.find({**REPRINT, "id": "M2a-061", "name": "x"}) is None


async def test_english_price_gets_same_art_photo() -> None:
    no_photo = {**ENGLISH, "id": "svp-999", "image": None, "pricing": {}}
    english = FakeTcgdex([no_photo])
    provider = TcgdexPriceProvider(english, FakeTcgdex([]), 1.16, art(FakeTcgdex([ORIGINAL]), english))  # type: ignore[arg-type]
    price = await provider.get_price("svp-999")
    assert price.image == "https://assets/ja/SV9/033/high.webp"
    assert price.image_source == "TCGdex (SV9 #033)"
    with_photo = await TcgdexPriceProvider(FakeTcgdex([ENGLISH]), None, 1.16, art(FakeTcgdex([]))).get_price("sv09-056")  # type: ignore[arg-type]
    assert with_photo.image_source is None

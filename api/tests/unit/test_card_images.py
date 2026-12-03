"""Фото карток і обкладинки сетів: optcgapi.com (One Piece), Scryfall (Magic) — без мережі (httpx.MockTransport).

Відповіді — скорочені справжні (03.12.2026): optcgapi /api/sets/card/OP01-001/, Scryfall /sets і /cards/collection.
"""

import json
from typing import Any

import httpx
import pytest

from app.container import _images
from app.core.config import Settings
from app.core.errors import UpstreamError
from app.integrations.justtcg import JustTcgClient
from app.integrations.optcgapi import OptcgClient
from app.integrations.scryfall import USER_AGENT, ScryfallClient
from app.schemas import SetBrief
from app.services.card_images import (
    CardImage,
    ImageQuery,
    MagicImages,
    OnePieceImages,
    mtg_names,
    op_code,
    pick_variant,
    qualifiers,
    scryfall_image,
)
from app.services.tcg_catalogs import JustTcgCatalog
from tests.unit.test_catalog_sources import DAY, JT_CARDS, SHANKS, http, recorder

IMG = "https://optcgapi.com/media/static/Card_Images"
OP01 = [
    {"card_name": "Shanks (120)", "card_set_id": "OP01-120", "market_price": 20, "card_image": f"{IMG}/OP01-120.jpg"},
    {
        "card_name": "Shanks (120) (Parallel)",
        "card_set_id": "OP01-120",
        "market_price": 900,
        "card_image": f"{IMG}/OP01-120_p1.jpg",
    },
    {
        "card_name": "Shanks (120) (Parallel) (Manga) (Alternate Art)",
        "card_set_id": "OP01-120",
        "market_price": 4000,
        "card_image": f"{IMG}/OP01-120_p2.jpg",
    },
    {"card_name": "Zoro (001)", "card_set_id": "OP01-001", "market_price": 1.69, "card_image": f"{IMG}/OP01-001.jpg"},
    {"card_name": "No image", "card_set_id": "OP01-002", "market_price": 99999},
]
ALL_SETS = [{"set_id": "OP-01", "set_name": "Romance Dawn"}, {"set_id": "OP14-EB04", "set_name": "Azure Sea"}]
ST01 = [{"card_name": "Luffy (001)", "card_set_id": "ST01-001", "market_price": 5, "card_image": f"{IMG}/ST01-001.jpg"}]


async def no_sleep(_: float) -> None:
    return None


def optcg(routes: dict[str, Any], requests: list[httpx.Request]) -> OnePieceImages:
    client = OptcgClient(http(recorder(routes, requests)), "https://op.test", sleep=no_sleep)
    return OnePieceImages(client, DAY, 100)


OP_ROUTES = {"/api/allSets/": ALL_SETS, "/api/sets/OP-01/": OP01, "/api/decks/ST-01/": ST01}


def op_set(set_id: str, code: str) -> SetBrief:
    return SetBrief(id=set_id, name=set_id, category="onepiece", code=code)


# ---------- One Piece ----------
class TestOnePiece:
    def test_codes_and_qualifiers(self) -> None:
        assert [op_code(c) for c in ("OP-17", "OP14-EB04", "EB05", "ST-31", "WSW")] == [
            "OP17",
            "OP14",
            "EB05",
            "ST31",
            None,
        ]
        assert qualifiers("Shanks (022) (Parallel) (Manga)") == {"parallel", "manga"}

    def test_pick_variant(self) -> None:
        exact = pick_variant("Shanks (Parallel) (Manga) (Alternate Art)", OP01[:3])
        assert exact["card_image"].endswith("_p2.jpg")
        assert pick_variant("Shanks", OP01[:3])["card_image"].endswith("OP01-120.jpg")
        # Позначки не збіглися: альтернативна картка — альтернативне фото, звичайна — звичайне.
        assert pick_variant("Shanks (SP)", OP01[:3])["card_image"].endswith("_p1.jpg")
        assert pick_variant("Shanks", OP01[1:3])["card_image"].endswith("_p1.jpg")

    @pytest.mark.anyio
    async def test_images_by_card_code_one_request_per_set(self) -> None:
        requests: list[httpx.Request] = []
        images = optcg(OP_ROUTES, requests)
        queries = [
            ImageQuery("a", "Shanks (Parallel) (Manga) (Alternate Art)", "OP01-120", "OP01: Romance Dawn"),
            ImageQuery("b", "Zoro", "op01-001", None),
            ImageQuery("c", "Luffy", "ST01-001", None),
            ImageQuery("d", "Not in optcgapi", "OP18-031", None),
            ImageQuery("e", "Promo", "P-001", None),
            ImageQuery("f", "No number", None, None),
        ]
        found = await images.images(queries)
        assert {k: v.url.rsplit("/", 1)[1] for k, v in found.items()} == {
            "a": "OP01-120_p2.jpg",
            "b": "OP01-001.jpg",
            "c": "ST01-001.jpg",
        }
        assert {v.source for v in found.values()} == {"optcgapi.com"}
        await images.images(queries[:1])
        assert [r.url.path for r in requests] == ["/api/allSets/", "/api/sets/OP-01/", "/api/decks/ST-01/"]
        assert requests[0].headers["User-Agent"].startswith("FluxApp/")

    @pytest.mark.anyio
    async def test_covers_most_expensive_card_warmed_in_background(self) -> None:
        requests: list[httpx.Request] = []
        images = optcg(OP_ROUTES, requests)
        sets = [op_set("op01", "OP01"), op_set("st01", "ST-01"), op_set("op14", "OP14-EB04"), op_set("x", "WSW")]
        assert await images.covers(sets) == {}  # перший виклик не чекає на завантаження
        await images.wait_warm()
        covers = await images.covers(sets)
        assert covers == {"op01": f"{IMG}/OP01-120_p2.jpg", "st01": f"{IMG}/ST01-001.jpg"}
        paths = [r.url.path for r in requests]
        assert paths.count("/api/sets/OP-01/") == 1
        assert "/api/sets/OP14-EB04/" in paths  # сету немає (404) — кешуємо порожній, без повторів
        await images.covers(sets)
        await images.wait_warm()
        assert len(requests) == len(paths)

    @pytest.mark.anyio
    async def test_client_errors(self) -> None:
        images = optcg({"/api/allSets/": httpx.Response(500)}, [])
        with pytest.raises(UpstreamError):
            await images.images([ImageQuery("a", "x", "OP01-001", None)])

        def down(_: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError("down")

        client = OptcgClient(http(down), "https://op.test", sleep=no_sleep)
        with pytest.raises(UpstreamError):
            await client.all_sets()
        assert (
            await optcg({"/api/allSets/": {"not": "a list"}}, []).images([ImageQuery("a", "x", "OP01-1", None)]) == {}
        )

    @pytest.mark.anyio
    async def test_pause_between_requests(self) -> None:
        slept: list[float] = []

        async def sleep(s: float) -> None:
            slept.append(s)

        client = OptcgClient(http(recorder(OP_ROUTES, [])), "https://op.test", clock=lambda: 100.0, sleep=sleep)
        await client.all_sets()
        await client.set_cards("OP-01")
        assert slept == [1.0]


# ---------- Magic ----------
SF_SETS = {
    "data": [
        {"code": "fdn", "name": "Foundations", "icon_svg_uri": "https://svgs.scryfall.io/sets/fdn.svg"},
        {"code": "trc", "name": "Star Trek Commander", "icon_svg_uri": "https://svgs.scryfall.io/sets/trc.svg"},
        {"code": "blb", "name": "Bloomburrow", "icon_svg_uri": "https://svgs.scryfall.io/sets/blb.svg"},
        {"code": "nameless"},
    ]
}


def sf_card(set_code: str, number: str, card_id: str, *, faces: bool = False) -> dict[str, Any]:
    uris = {"normal": f"https://cards.scryfall.io/normal/{card_id}.jpg"}
    if faces:
        return {"id": card_id, "set": set_code, "collector_number": number, "card_faces": [{"image_uris": uris}]}
    return {"id": card_id, "set": set_code, "collector_number": number, "image_uris": uris}


COLLECTION = {
    "data": [
        sf_card("fdn", "439", "sf-elves"),
        sf_card("trc", "12", "sf-kirk", faces=True),
        sf_card("xxx", "1", "sf-by-id"),
        {"id": "no-image", "set": "fdn", "collector_number": "1"},
    ]
}


def scryfall(routes: dict[str, Any], requests: list[httpx.Request]) -> MagicImages:
    client = ScryfallClient(http(recorder(routes, requests)), "https://sf.test", sleep=no_sleep)
    return MagicImages(client, DAY, 100)


class TestMagic:
    def test_set_name_variants(self) -> None:
        assert mtg_names("Commander: Star Trek")[:2] == ["commander: star trek", "star trek commander"]
        assert "bloomburrow" in mtg_names("Promo Pack: Bloomburrow")
        assert "promo pack" not in mtg_names("Promo Pack: Bloomburrow")
        assert scryfall_image({"card_faces": [{}]}) is None

    @pytest.mark.anyio
    async def test_covers_are_set_icons(self) -> None:
        requests: list[httpx.Request] = []
        images = scryfall({"/sets": SF_SETS}, requests)
        sets = [
            SetBrief(id="fdn-jt", name="Foundations", category="magic", code="F"),
            SetBrief(id="trc-jt", name="Commander: Star Trek", category="magic", code="CST"),
            SetBrief(id="nope", name="Unknown Set", category="magic", code="US"),
        ]
        assert await images.covers(sets) == {
            "fdn-jt": "https://svgs.scryfall.io/sets/fdn.svg",
            "trc-jt": "https://svgs.scryfall.io/sets/trc.svg",
        }
        await images.covers(sets)
        assert len(requests) == 1  # список сетів — раз на добу
        assert requests[0].headers["User-Agent"] == USER_AGENT
        assert requests[0].headers["Accept"] == "application/json"

    @pytest.mark.anyio
    async def test_images_by_set_and_collector_number_one_request(self) -> None:
        requests: list[httpx.Request] = []
        images = scryfall({"/sets": SF_SETS, "/cards/collection": COLLECTION}, requests)
        queries = [
            ImageQuery("elves", "Llanowar Elves", "439", "Foundations"),
            ImageQuery("kirk", "Kirk", "12", "Commander: Star Trek"),
            ImageQuery("by-id", "Odd", "7", "Unknown Set", scryfall_id="sf-by-id"),
            ImageQuery("lost", "Lost", None, "Unknown Set"),
        ]
        found = await images.images(queries)
        assert found == {
            "elves": CardImage("https://cards.scryfall.io/normal/sf-elves.jpg", "Scryfall"),
            "kirk": CardImage("https://cards.scryfall.io/normal/sf-kirk.jpg", "Scryfall"),
            "by-id": CardImage("https://cards.scryfall.io/normal/sf-by-id.jpg", "Scryfall"),
        }
        sent = json.loads(requests[1].content)["identifiers"]
        assert sent == [
            {"set": "fdn", "collector_number": "439"},
            {"set": "trc", "collector_number": "12"},
            {"id": "sf-by-id"},
        ]
        # Повторно — з кешу, без запитів.
        assert await images.images(queries[:2]) == {k: found[k] for k in ("elves", "kirk")}
        assert len(requests) == 2  # /sets + одна /cards/collection
        assert await images.images([queries[3]]) == {}

    @pytest.mark.anyio
    async def test_rate_limit_and_errors(self) -> None:
        slept: list[float] = []

        async def sleep(s: float) -> None:
            slept.append(s)

        ok = http(recorder({"/sets": SF_SETS, "/cards/collection": {"data": []}}, []))
        client = ScryfallClient(ok, "https://sf.test", clock=lambda: 50.0, sleep=sleep)
        await client.sets()
        await client.collection([{"id": str(i)} for i in range(80)])  # 75 + 5: два запити
        assert slept == [0.5, 0.5]

        busy = ScryfallClient(http(recorder({"/sets": httpx.Response(429)}, [])), "https://sf.test", sleep=no_sleep)
        with pytest.raises(UpstreamError, match="ліміт"):
            await busy.sets()
        broken = ScryfallClient(http(recorder({}, [])), "https://sf.test", sleep=no_sleep)
        with pytest.raises(UpstreamError):
            await broken.sets()

        def down(_: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError("down")

        with pytest.raises(UpstreamError):
            await ScryfallClient(http(down), "https://sf.test", sleep=no_sleep).sets()
        odd = ScryfallClient(http(recorder({"/sets": ["not", "a dict"]}, [])), "https://sf.test", sleep=no_sleep)
        assert await odd.sets() == []


# ---------- Каталог JustTCG з фото ----------
JT_ROUTES = {
    "/v1/sets": {"data": [{"id": "op01", "name": "OP01: Romance Dawn", "cards_count": 161}]},
    "/v1/cards": JT_CARDS,
}


def catalog_with(images: Any, requests: list[httpx.Request], routes: dict[str, Any] = JT_ROUTES) -> JustTcgCatalog:
    client = JustTcgClient(http(recorder(routes, requests)), "jt-key", "https://jt.test/v1/")
    return JustTcgCatalog(client, "onepiece", 20, DAY, 100, images=images)


class TestCatalogPhotos:
    @pytest.mark.anyio
    async def test_page_and_price_get_photo_and_source(self) -> None:
        images = optcg(OP_ROUTES, [])
        catalog = catalog_with(images, [])
        page = await catalog.set_cards("op01")
        assert [c.image for c in page.cards] == [f"{IMG}/OP01-120_p2.jpg"]
        price = await catalog.get_price(SHANKS)  # з кешу сторінки
        assert (price.image, price.image_source) == (f"{IMG}/OP01-120_p2.jpg", "optcgapi.com")

    @pytest.mark.anyio
    async def test_single_card_photo(self) -> None:
        catalog = catalog_with(optcg(OP_ROUTES, []), [], {"/v1/cards": {"data": JT_CARDS["data"][1:2]}})
        price = await catalog.get_price(SHANKS)
        assert price.image_source == "optcgapi.com"

    @pytest.mark.anyio
    async def test_covers_on_sets(self) -> None:
        images = optcg(OP_ROUTES, [])
        catalog = catalog_with(images, [])
        await catalog.list_sets()
        await images.wait_warm()
        assert [s.logo for s in await catalog.list_sets()] == [f"{IMG}/OP01-120_p2.jpg"]

    @pytest.mark.anyio
    async def test_photo_source_down_keeps_data(self) -> None:
        images = optcg({"/api/allSets/": httpx.Response(503)}, [])
        catalog = catalog_with(images, [])
        page = await catalog.set_cards("op01")
        assert page.cards[0].image is None
        assert page.cards[0].price is not None
        assert (await catalog.get_price(SHANKS)).image_source is None
        assert [s.logo for s in await catalog.list_sets()] == [None]


def test_container_picks_photo_source_per_game() -> None:
    settings = Settings()
    client = httpx.AsyncClient()
    assert isinstance(_images("onepiece", settings, client), OnePieceImages)
    assert isinstance(_images("magic", settings, client), MagicImages)
    assert _images("yugioh", settings, client) is None
    assert _images("lorcana", settings, client) is None

"""JustTCG, CardSight AI, TCGdex-сети: клієнти, розбір відповідей, кеш — без мережі (httpx.MockTransport).

Фікстури — скорочені справжні відповіді (03.12.2026): JustTCG /cards для OP01 Romance Dawn,
CardSight /v1/pricing для Victor Wembanyama (2023 Panini Prizm Draft Picks #2).
"""

import json
from collections.abc import Callable
from datetime import date
from pathlib import Path
from typing import Any

import httpx
import pytest

from app.container import _catalogs
from app.core.cache import TTLCache
from app.core.config import Settings
from app.core.errors import NotFoundError, UpstreamError
from app.domain.set_codes import SPORTS_MAKERS, set_code
from app.integrations.cardsight import CardSightClient
from app.integrations.justtcg import JustTcgClient
from app.integrations.tcgdex import TcgdexClient
from app.services.sports_catalog import CardSightCatalog, parse_cardsight_price, prefer_base
from app.services.tcg_catalogs import JustTcgCatalog, TcgdexSetCatalog, from_timestamp, parse_justtcg_price

FIXTURES = Path(__file__).parents[1] / "fixtures"
JT_CARDS: dict[str, Any] = json.loads((FIXTURES / "justtcg_op01_cards.json").read_text(encoding="utf-8"))
CS_PRICE: dict[str, Any] = json.loads((FIXTURES / "cardsight_pricing_wembanyama.json").read_text(encoding="utf-8"))
SHANKS = "8fa6bdbf-b92f-58ce-8702-6c07185c5345"
WEMBY = "2d14868b-f060-4830-85c8-44e1e9560b15"
DAY = 86400

Handler = Callable[[httpx.Request], httpx.Response]


def http(handler: Handler) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler), base_url="https://tcgdex.test")


def recorder(routes: dict[str, Any], requests: list[httpx.Request]) -> Handler:
    """Відповідь за шляхом запиту; невідомий шлях — 404."""

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        body = routes.get(request.url.path)
        if isinstance(body, httpx.Response):
            return body
        return httpx.Response(200, json=body) if body is not None else httpx.Response(404, json={})

    return handle


# ---------- JustTCG ----------
def justtcg(routes: dict[str, Any], requests: list[httpx.Request]) -> JustTcgCatalog:
    client = JustTcgClient(http(recorder(routes, requests)), "jt-key", "https://jt.test/v1/")
    return JustTcgCatalog(client, "onepiece", page_size=20, ttl_seconds=DAY, max_entries=100)


JT_SETS = {
    "data": [
        {"id": "op01", "name": "Romance Dawn", "cards_count": 161, "release_date": "2022-12-02T00:00:00.000Z"},
        {"id": "op14", "name": "Azure Sea", "cards_count": 211, "release_date": "2026-01-16T00:00:00.000Z"},
        {"id": "box-only", "name": "Booster Box", "cards_count": 0, "release_date": "2024-06-28T00:00:00.000Z"},
        {"name": "no id"},
    ],
    "meta": {"hasMore": False},
}


class TestJustTcg:
    @pytest.mark.anyio
    async def test_sets_newest_first_without_sealed_only(self) -> None:
        requests: list[httpx.Request] = []
        catalog = justtcg({"/v1/sets": JT_SETS}, requests)
        sets = await catalog.list_sets()
        assert [s.id for s in sets] == ["op14", "op01"]
        assert (sets[1].release_date, sets[1].year, sets[1].card_count) == ("2022-12-02", "2022", 161)
        await catalog.list_sets()
        assert len(requests) == 1  # другий раз — з кешу
        (req,) = requests
        assert str(req.url) == "https://jt.test/v1/sets?game=one-piece-card-game"
        assert req.headers["x-api-key"] == "jt-key"

    @pytest.mark.anyio
    async def test_set_cards_skip_sealed_and_prime_prices(self) -> None:
        requests: list[httpx.Request] = []
        catalog = justtcg({"/v1/cards": {**JT_CARDS, "meta": {"hasMore": True}}}, requests)
        page = await catalog.set_cards("op01-romance-dawn-one-piece-card-game")
        assert [c.id for c in page.cards] == [SHANKS]  # бустер-бокси (Sealed) відкинуто
        card = page.cards[0]
        assert (card.number, card.rarity, card.price, card.image) == ("OP01-120", "Secret Rare", 3998.74, None)
        assert page.next_offset == 20
        assert dict(requests[0].url.params) == {
            "game": "one-piece-card-game",
            "set": "op01-romance-dawn-one-piece-card-game",
            "offset": "0",
            "limit": "20",
        }
        price = await catalog.get_price(SHANKS)
        assert price.raw[0].market == 3998.74
        assert len(requests) == 1  # ціна прийшла разом зі сторінкою — окремого запиту немає

    @pytest.mark.anyio
    async def test_get_price_by_id_and_not_found(self) -> None:
        requests: list[httpx.Request] = []
        catalog = justtcg({"/v1/cards": {"data": JT_CARDS["data"][1:2]}}, requests)
        price = await catalog.get_price(SHANKS)
        assert (price.name, price.category) == ("Shanks (Parallel) (Manga) (Alternate Art)", "onepiece")
        assert requests[0].url.params["cardId"] == SHANKS
        empty = justtcg({"/v1/cards": {"data": []}}, [])
        with pytest.raises(NotFoundError):
            await empty.get_price("nope")

    def test_parse_price_prefers_near_mint_english(self) -> None:
        item = {
            "name": "Luffy",
            "set_name": "OP01",
            "variants": [
                {"condition": "Lightly Played", "printing": "Normal", "price": 5},
                {"condition": "Near Mint", "printing": "Normal", "language": "Japanese", "price": 1},
                {"condition": "Near Mint", "printing": "Normal", "language": "English", "price": 8, "lastUpdated": 0},
                {"condition": "Near Mint", "printing": "Foil", "price": 20, "minPrice30d": 15, "maxPrice30d": 25},
                {"condition": "Near Mint", "printing": "Foil", "price": 99},
                {"condition": "Near Mint", "printing": "Normal", "price": None},
            ],
        }
        price = parse_justtcg_price("id-1", item, "onepiece")
        assert [(p.variant, p.market, p.low, p.high) for p in price.raw] == [
            ("normal", 8, None, None),
            ("foil", 20, 15, 25),
        ]
        assert "Near Mint" in price.notes[0]
        assert price.graded is None

    def test_parse_price_without_variants(self) -> None:
        price = parse_justtcg_price("id-1", {"variants": None}, "magic")
        assert price.raw == []
        assert price.name == "id-1"
        assert "немає ціни" in price.notes[0]

    def test_from_timestamp(self) -> None:
        assert from_timestamp(1796301159) == "2026-12-03T12:32:39+00:00"
        assert from_timestamp(None) is None
        assert from_timestamp(-1) is None


class TestJustTcgClient:
    @pytest.mark.anyio
    @pytest.mark.parametrize(
        ("status", "message"),
        [(401, "відхилив ключ"), (403, "відхилив ключ"), (429, "Вичерпано ліміт"), (500, r"помилкою \(500\)")],
    )
    async def test_http_errors(self, status: int, message: str) -> None:
        client = JustTcgClient(http(lambda _: httpx.Response(status, json={})), "k", "https://jt.test/v1")
        with pytest.raises(UpstreamError, match=message):
            await client.sets("one-piece-card-game")

    @pytest.mark.anyio
    async def test_network_error(self) -> None:
        def handle(request: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError("down", request=request)

        with pytest.raises(UpstreamError, match="недоступний"):
            await JustTcgClient(http(handle), "k", "https://jt.test/v1").sets("yugioh")

    @pytest.mark.anyio
    @pytest.mark.parametrize("body", [[], {"data": None, "meta": None}, {"data": ["x"]}])
    async def test_unexpected_body(self, body: Any) -> None:
        client = JustTcgClient(http(lambda _: httpx.Response(200, json=body)), "k", "https://jt.test/v1")
        assert await client.cards("yugioh", "s", 0, 20) == ([], False)

    @pytest.mark.anyio
    async def test_not_found_is_empty(self) -> None:
        client = JustTcgClient(http(lambda _: httpx.Response(404, json={})), "k", "https://jt.test/v1")
        assert await client.card("nope") is None


# ---------- CardSight AI ----------
def cardsight(routes: dict[str, Any], requests: list[httpx.Request]) -> CardSightCatalog:
    client = CardSightClient(http(recorder(routes, requests)), "cs-key", "https://cs.test/")
    return CardSightCatalog(
        client, page_size=2, ttl_seconds=DAY, max_entries=100, today=lambda: date(2026, 12, 3), request_gap=0
    )


class TestCardSight:
    @pytest.mark.anyio
    async def test_sets_are_recent_releases_of_each_sport(self) -> None:
        requests: list[httpx.Request] = []
        release = {"id": "r-1", "name": "Panini Prizm", "year": "2025"}
        catalog = cardsight({"/v1/catalog/releases": {"releases": [release, {"name": "no id"}]}}, requests)
        sets = await catalog.list_sets()
        assert {s.series for s in sets} == {"Baseball", "Basketball", "Football", "Hockey", "Soccer"}
        assert all((s.id, s.category, s.year) == ("r-1", "sports", "2025") for s in sets)
        await catalog.list_sets()
        assert len(requests) == 5  # по запиту на вид спорту, далі — з кешу
        params = dict(requests[1].url.params)
        assert params == {"segment": "basketball", "min_year": "2024", "sort": "year", "order": "desc", "take": "20"}
        assert requests[0].headers["X-API-Key"] == "cs-key"

    @pytest.mark.anyio
    async def test_sets_with_photos_get_cover_in_background(self) -> None:
        requests: list[httpx.Request] = []
        releases = {"releases": [{"id": "r-photo", "name": "Topps", "year": "2026"}, {"id": "r-none", "name": "Hoops"}]}
        routes = {
            "/v1/catalog/releases": releases,
            "/v1/catalog/releases/r-photo/cards": {"cards": [{"id": "c-0"}, {"id": "c-1"}], "total_count": 2},
            "/v1/catalog/releases/r-none/cards": {"cards": [{"id": "c-9"}], "total_count": 1},  # c-9 — справжній 404
            "/v1/images/cards/c-0": httpx.Response(429),  # збій перевірки — обкладинкою не стає
            "/v1/images/cards/c-1": httpx.Response(200, content=b"\xff\xd8\xffjpeg"),
        }
        catalog = cardsight(routes, requests)
        first = await catalog.list_sets()
        assert all(s.logo is None for s in first)  # список не чекає перевірки фото
        probe = catalog._probe
        assert probe is not None
        await probe
        covers = {s.id: s.logo for s in await catalog.list_sets()}
        assert covers == {"r-photo": "/images/sports/c-1", "r-none": None}  # застосунок поставить r-photo першим
        assert catalog._probe is probe  # обидва сети вже перевірені — нової перевірки немає
        assert len([r for r in requests if r.url.path.endswith("/cards")]) == 2  # по запиту на сет

    @pytest.mark.anyio
    async def test_cover_is_player_not_redemption(self) -> None:
        cards = [
            {
                "id": "redeem",
                "name": "Redemption Card",
                "number": "DP-1",
                "setName": "2026 NHL Draft #1 Pick Redemption",
            },
            {"id": "insert", "name": "Cole Caufield", "number": "SH-1", "setName": "Super Script"},
            {"id": "base", "name": "Cole Caufield", "number": "4", "setName": "Base Set"},
        ]
        photo = httpx.Response(200, content=b"\xff\xd8\xffjpeg")
        routes = {
            "/v1/catalog/releases": {"releases": [{"id": "r-1", "name": "Upper Deck MVP"}]},
            "/v1/catalog/releases/r-1/cards": {"cards": cards, "total_count": 3},
            **{f"/v1/images/cards/{c['id']}": photo for c in cards},
        }
        catalog = cardsight(routes, [])
        await catalog.list_sets()
        assert catalog._probe is not None
        await catalog._probe
        assert {s.logo for s in await catalog.list_sets()} == {"/images/sports/base"}

    @pytest.mark.anyio
    async def test_cover_retried_after_429_and_cached_page(self) -> None:
        requests: list[httpx.Request] = []
        routes: dict[str, Any] = {
            "/v1/catalog/releases": {"releases": [{"id": "r-1", "name": "Topps"}]},
            "/v1/catalog/releases/r-1/cards": {"cards": [{"id": "c-1"}], "total_count": 1},
            "/v1/images/cards/c-1": httpx.Response(429),
        }
        catalog = cardsight(routes, requests)
        await catalog.set_cards("r-1")  # сторінка вже в кеші до перевірки
        await catalog.list_sets()
        assert catalog._probe is not None
        await catalog._probe
        assert all(s.logo is None for s in await catalog.list_sets())  # 429 — не «без фото на 30 днів»
        routes["/v1/images/cards/c-1"] = httpx.Response(200, content=b"\xff\xd8\xffjpeg")
        await catalog._probe  # друга перевірка, запущена попереднім list_sets
        assert {s.logo for s in await catalog.list_sets()} == {"/images/sports/c-1"}
        assert len([r for r in requests if r.url.path.endswith("/cards")]) == 1  # сторінка — з кешу

    @pytest.mark.anyio
    async def test_cover_probe_survives_unexpected_error(self) -> None:
        routes = {
            "/v1/catalog/releases": {"releases": [{"id": "r-1", "name": "Topps"}]},
            "/v1/catalog/releases/r-1/cards": httpx.Response(200, content=b"not json"),
        }
        catalog = cardsight(routes, [])
        await catalog.list_sets()
        assert catalog._probe is not None
        await catalog._probe  # не падає: лише запис у лог

    @pytest.mark.anyio
    async def test_cover_probe_stops_on_limit(self) -> None:
        routes = {
            "/v1/catalog/releases": {"releases": [{"id": "r-1", "name": "Topps"}]},
            "/v1/catalog/releases/r-1/cards": httpx.Response(429),
        }
        catalog = cardsight(routes, [])
        await catalog.list_sets()
        assert catalog._probe is not None
        await catalog._probe  # без винятку: спробуємо при наступному відкритті списку
        assert all(s.logo is None for s in await catalog.list_sets())

    @pytest.mark.anyio
    async def test_release_cards_paging(self) -> None:
        cards = {
            "cards": [
                {
                    "id": "c-1",
                    "name": "James Conner",
                    "number": "1",
                    "setName": "Base Set",
                    "releaseName": "Clearly Donruss",
                    "releaseYear": "2023",
                },
                {"id": "c-2", "name": "Kyler Murray", "number": "2", "setName": "Base Set"},
                {"name": "no id"},
            ],
            "total_count": 100,
        }
        requests: list[httpx.Request] = []
        routes = {
            "/v1/catalog/releases/r-1/cards": cards,
            "/v1/images/cards/c-1": httpx.Response(200, content=b"\xff\xd8\xff\xe0jpeg"),
            "/v1/images/cards/c-2": httpx.Response(500),  # збій перевірки — посилання лишаємо
        }
        catalog = cardsight(routes, requests)
        page = await catalog.set_cards("r-1")
        assert [c.id for c in page.cards] == ["c-1", "c-2"]
        first = page.cards[0]
        assert (first.set_name, first.rarity, first.image) == ("2023 Clearly Donruss", "Base Set", "/images/sports/c-1")
        assert page.cards[1].image == "/images/sports/c-2"
        assert page.next_offset == 3
        assert dict(requests[0].url.params) == {"skip": "0", "take": "2", "sort": "number"}
        last = await cardsight({"/v1/catalog/releases/r-1/cards": {"cards": [], "total_count": 0}}, []).set_cards("r-1")
        assert (last.cards, last.next_offset) == ([], None)

    @pytest.mark.anyio
    async def test_price_from_real_response(self) -> None:
        requests: list[httpx.Request] = []
        catalog = cardsight({f"/v1/pricing/{WEMBY}": CS_PRICE}, requests)
        price = await catalog.get_price(WEMBY)
        await catalog.get_price(WEMBY)
        assert len(requests) == 1
        assert dict(requests[0].url.params) == {"period": "90d", "limit": "100"}
        assert (price.name, price.set_name, price.category) == (
            "Victor Wembanyama",
            "2023 Panini Prizm Draft Picks",
            "sports",
        )
        (raw,) = price.raw
        # Базова версія (18.50, 13.99) має пріоритет над паралеллю Green (59.99).
        assert raw.market == pytest.approx(16.245, abs=0.006)
        assert (raw.low, raw.high, raw.variant) == (13.99, 18.5, "base")
        # PSA 10: база 106.63, паралель Red 265 — беремо базу.
        assert price.graded == {"PSA 10": 106.63}
        assert price.graded_source == "CardSight AI"
        assert any("мало продажів" in n for n in price.notes)

    @pytest.mark.anyio
    async def test_price_not_found(self) -> None:
        catalog = cardsight({}, [])
        with pytest.raises(NotFoundError):
            await catalog.get_price("nope")

    def test_price_without_sales(self) -> None:
        price = parse_cardsight_price("c-1", {"card": {"name": "X"}, "raw": {"records": []}, "graded": []})
        assert price.raw == []
        assert price.graded is None
        assert price.notes == ["За 90 днів немає продажів raw.", "Немає продажів PSA 9/10 за 90 днів."]

    def test_parallels_only_and_other_companies(self) -> None:
        data = {
            "card": {"name": "X", "set": {"name": "Base Set"}},
            "raw": {"records": [{"price": 10, "parallel_id": "p"}, {"price": 0}, {"price": "x"}]},
            "graded": [
                {"company_name": "BGS", "grades": [{"grade_value": "10", "records": [{"price": 500}]}]},
                {
                    "company_name": "PSA",
                    "grades": [
                        {"grade_value": "8", "records": [{"price": 1}]},
                        {"grade_value": "9", "records": [{"price": 30}, {"price": 40}, {"price": 50}]},
                        {"grade_value": "10", "records": []},
                    ],
                },
            ],
        }
        price = parse_cardsight_price("c-1", data)
        assert price.raw[0].variant == "parallels"
        assert price.set_name == "Base Set"
        assert price.graded == {"PSA 9": 40.0}
        assert not any("мало продажів" in n for n in price.notes)

    def test_prefer_base(self) -> None:
        assert prefer_base([{"price": 5}, {"price": 9, "parallel_id": "p"}]) == ([5.0], True)
        assert prefer_base([]) == ([], False)

    @pytest.mark.anyio
    async def test_image_cached(self) -> None:
        requests: list[httpx.Request] = []

        def handle(request: httpx.Request) -> httpx.Response:
            requests.append(request)
            return httpx.Response(200, content=b"\xff\xd8\xffjpeg")

        client = CardSightClient(http(handle), "k", "https://cs.test")
        catalog = CardSightCatalog(client, page_size=2, ttl_seconds=DAY, max_entries=10, request_gap=0)
        assert await catalog.image("c-1") == b"\xff\xd8\xffjpeg"
        assert await catalog.image("c-1") == b"\xff\xd8\xffjpeg"
        assert len(requests) == 1
        assert requests[0].url.params["format"] == "raw"

    @pytest.mark.anyio
    async def test_image_missing(self) -> None:
        client = CardSightClient(http(lambda _: httpx.Response(404)), "k", "https://cs.test")
        assert await client.image("nope") is None


class TestCardSightClient:
    @pytest.mark.anyio
    @pytest.mark.parametrize(
        ("status", "message"),
        [(401, "відхилив ключ"), (403, "відхилив ключ"), (429, "Вичерпано ліміт"), (500, r"помилкою \(500\)")],
    )
    async def test_http_errors(self, status: int, message: str) -> None:
        client = CardSightClient(http(lambda _: httpx.Response(status, json={})), "k", "https://cs.test")
        with pytest.raises(UpstreamError, match=message):
            await client.releases("baseball", 2024, 20)

    @pytest.mark.anyio
    async def test_network_error(self) -> None:
        def handle(request: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError("down", request=request)

        with pytest.raises(UpstreamError, match="недоступний"):
            await CardSightClient(http(handle), "k", "https://cs.test").pricing("c-1", "90d")

    @pytest.mark.anyio
    async def test_invalid_id_is_not_found(self) -> None:
        client = CardSightClient(http(lambda _: httpx.Response(400, json={})), "k", "https://cs.test")
        assert await client.pricing("not-a-uuid", "90d") is None

    @pytest.mark.anyio
    @pytest.mark.parametrize("body", [[], {"data": {"raw": {}}}, {"releases": None}])
    async def test_unexpected_body(self, body: Any) -> None:
        client = CardSightClient(http(lambda _: httpx.Response(200, json=body)), "k", "https://cs.test")
        assert await client.pricing("c-1", "90d") is None
        assert await client.releases("baseball", 2024, 20) == []
        assert await client.release_cards("r-1", 0, 2) == ([], 0)


# ---------- Pokémon (TCGdex) ----------
class TestTcgdexSets:
    @pytest.mark.anyio
    async def test_sets_and_cards(self) -> None:
        routes = {
            "/sets": [
                {
                    "id": "base1",
                    "name": "Base Set",
                    "logo": "https://assets.tcgdex.net/en/base/base1/logo",
                    "cardCount": {"total": 102},
                },
                {"id": "sv01", "name": "Scarlet & Violet", "cardCount": {"official": 198}},
                {"name": "no id"},
            ],
            "/sets/base1": {
                "name": "Base Set",
                "cards": [
                    {"id": f"base1-{i}", "localId": str(i), "name": f"Card {i}", "image": f"https://img/{i}"}
                    for i in range(1, 103)
                ]
                + [{"name": "no id"}],
            },
        }
        requests: list[httpx.Request] = []
        tcgdex = TcgdexClient(http(recorder(routes, requests)), TTLCache(DAY))
        catalog = TcgdexSetCatalog(tcgdex, DAY, 100)
        sets = await catalog.list_sets()
        assert [s.id for s in sets] == ["sv01", "base1"]  # нові першими
        assert (sets[1].card_count, sets[1].logo) == (102, "https://assets.tcgdex.net/en/base/base1/logo.webp")
        page = await catalog.set_cards("base1")
        assert len(page.cards) == 100
        assert page.next_offset == 100
        assert page.cards[0].image == "https://img/1/high.webp"
        rest = await catalog.set_cards("base1", 100)
        assert ([c.id for c in rest.cards], rest.next_offset) == (["base1-101", "base1-102"], None)
        assert [r.url.path for r in requests] == ["/sets", "/sets/base1"]  # сет завантажено один раз
        with pytest.raises(NotFoundError):
            await catalog.set_cards("nope")


# ---------- Контейнер ----------
class TestContainer:
    def test_without_keys_only_pokemon(self) -> None:
        settings = Settings(_env_file=None, justtcg_api_key=None, cardsight_api_key=None)  # type: ignore[call-arg]
        catalogs, sports = _catalogs(settings, httpx.AsyncClient(), TcgdexClient(httpx.AsyncClient(), TTLCache(1)))
        assert list(catalogs) == ["pokemon"]
        assert sports is None

    def test_with_keys_all_categories(self) -> None:
        settings = Settings(_env_file=None, justtcg_api_key="k", cardsight_api_key="k")  # type: ignore[call-arg]
        catalogs, sports = _catalogs(settings, httpx.AsyncClient(), TcgdexClient(httpx.AsyncClient(), TTLCache(1)))
        assert set(catalogs) == {"pokemon", "onepiece", "magic", "yugioh", "lorcana", "sports"}
        assert catalogs["sports"] is sports

    def test_cache_ttl_at_least_a_day(self) -> None:
        with pytest.raises(ValueError, match="86400"):
            Settings(catalog_cache_ttl_seconds=3600)


# ---------- Обкладинки й коди сетів ----------
class TestSetCovers:
    @pytest.mark.parametrize(
        ("name", "code"),
        [
            ("OP01: Romance Dawn", "OP01"),
            ("EB05: Extra Booster One Piece Heroines Edition Vol. 2", "EB05"),
            ("OP14-EB04: The Azure Sea's Seven", "OP14-EB04"),
            ("ST-31 Starter Deck", "ST-31"),
            ("Adventure on Kami's Island", "AKI"),
            ("One Piece Promotion Cards", "OPPC"),
            ("Foundations", "F"),
            ("", ""),
        ],
    )
    def test_tcg_codes(self, name: str, code: str) -> None:
        assert set_code(name) == code

    @pytest.mark.parametrize(
        ("name", "code"),
        [
            ("Panini Prizm WNBA", "PRIZM WNBA"),
            ("Upper Deck MVP", "MVP"),
            ("Topps Flagship Basketball", "FLAGSHIP"),
            ("NBA Hoops", "NBA HOOPS"),
            ("Panini", "PANINI"),
        ],
    )
    def test_sports_codes(self, name: str, code: str) -> None:
        assert set_code(name, SPORTS_MAKERS) == code

    @pytest.mark.anyio
    async def test_sports_sets_have_codes_and_no_covers(self) -> None:
        requests: list[httpx.Request] = []
        routes = {
            "/v1/catalog/releases": {"releases": [{"id": "r-1", "name": "Panini Prizm", "year": "2025"}]},
            "/v1/catalog/releases/r-1/cards": {"cards": [{"id": "c-1", "name": "A"}], "total_count": 1},
        }
        catalog = cardsight(routes, requests)
        await catalog.set_cards("r-1")
        sets = await catalog.list_sets()
        assert {(s.code, s.logo) for s in sets} == {("PRIZM", None)}
        # Сторінка релізу + перевірка фото картки (у ліміт не рахується) + 5 видів спорту; для обкладинок — нічого.
        paths = [r.url.path for r in requests]
        assert paths[:2] == ["/v1/catalog/releases/r-1/cards", "/v1/images/cards/c-1"]
        assert len(paths) == 7
        assert (await catalog.set_cards("r-1")).cards[0].image is None  # фото немає (404) — без посилання

    @pytest.mark.anyio
    async def test_justtcg_sets_have_codes_and_no_logo(self) -> None:
        sets = await justtcg({"/v1/sets": JT_SETS}, []).list_sets()
        assert [(s.code, s.logo) for s in sets] == [("AS", None), ("RD", None)]

    @pytest.mark.anyio
    async def test_card_number_in_price(self) -> None:
        catalog = justtcg({"/v1/cards": {"data": JT_CARDS["data"][1:2]}}, [])
        assert (await catalog.get_price(SHANKS)).number == "OP01-120"
        sports = cardsight({f"/v1/pricing/{WEMBY}": CS_PRICE}, [])
        assert (await sports.get_price(WEMBY)).number == "2"

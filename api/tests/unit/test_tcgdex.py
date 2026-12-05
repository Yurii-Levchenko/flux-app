"""TCGdex-клієнт, ціни й каталог — на справжньому коді з підміненим HTTP (httpx.MockTransport)."""

from collections.abc import Callable
from typing import Any

import httpx
import pytest

from app.core.cache import TTLCache
from app.core.errors import NotFoundError, UpstreamError
from app.integrations.tcgdex import Card, TcgdexClient
from app.schemas import CardReading
from app.services.catalog import (
    TcgdexCatalog,
    is_japanese_card,
    local_number,
    match_sets,
    normalize,
    number_key,
    same_number,
    set_match_rank,
)
from app.services.pricing import (
    GRADED_JAPANESE_NOTE,
    NO_PRICES_NOTE,
    CardPriceService,
    TcgdexPriceProvider,
    parse_price,
    usd_from_eur,
)
from tests.fakes import FakeGradedPrices

CHARIZARD: dict[str, Any] = {
    "id": "base1-4",
    "name": "Charizard",
    "image": "https://assets.tcgdex.net/en/base/base1/4",
    "set": {"name": "Base Set"},
    "pricing": {
        "tcgplayer": {
            "unit": "USD",
            "updated": "2026-11-29",
            "holofoil": {"lowPrice": 500, "marketPrice": 1000, "highPrice": 3000},
        },
        "cardmarket": {"unit": "EUR", "updated": "2026-11-29", "low": 50, "trend": 400},
    },
}
CARDS: dict[str, dict[str, Any]] = {
    "base1-4": CHARIZARD,
    "base2-4": {"id": "base2-4", "name": "Charizard", "set": {"name": "Base Set 2"}},
    "ecard-6": {"id": "ecard-6", "name": "Charizard", "set": {"name": "Expedition Base Set"}},
}
SEARCH = [
    {"id": "base2-4", "name": "Charizard", "localId": "4"},
    {"id": "ecard-6", "name": "Charizard", "localId": "4"},
    {"id": "base1-4", "name": "Charizard", "localId": "4", "image": "https://img/base1/4"},
]

SETS = [
    {"id": "base1", "name": "Base Set"},
    {"id": "base2", "name": "Base Set 2"},
    {"id": "ecard", "name": "Expedition Base Set"},
    {"id": "30th", "name": "30th Celebration"},
    {"id": "30th-c", "name": "30th Classic Collection"},
    {"id": "cel25", "name": "Celebrations"},
    {"name": "Без ID"},
]
SET_30TH = {
    "id": "30th",
    "name": "30th Celebration",
    "cards": [
        {"id": "30th-001", "localId": "001", "name": "Bulbasaur"},
        {"id": "30th-149", "localId": "149", "name": "Pikachu ex", "image": "https://img/30th/149"},
        {"id": "30th-037", "localId": "037", "name": "Pikachu", "image": "https://img/30th/037"},
        {"id": "30th-023", "localId": "023", "name": "Pikachu"},
    ],
}

Handler = Callable[[httpx.Request], httpx.Response]


def search_results(params: httpx.QueryParams) -> list[dict[str, Any]]:
    if params.get("localId") == "999" or params.get("hp") == "eq:999":
        return []
    return SEARCH[2:] if params.get("hp") else SEARCH


def sets_response(path: str) -> httpx.Response:
    found = {"/sets": SETS, "/sets/30th": SET_30TH}.get(path)
    return httpx.Response(200, json=found) if found is not None else httpx.Response(404, json={"error": "not found"})


def tcgdex_handler(requests: list[httpx.Request]) -> Handler:
    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        path = request.url.path
        if path.startswith("/sets"):
            return sets_response(path)
        if path == "/cards":
            return httpx.Response(200, json=search_results(request.url.params))
        card_id = path.rsplit("/", 1)[-1]
        if card_id in CARDS:
            return httpx.Response(200, json=CARDS[card_id])
        if card_id == "boom":
            return httpx.Response(500)
        return httpx.Response(404, json={"error": "not found"})

    return handle


def make_client(handler: Handler) -> TcgdexClient:
    http = httpx.AsyncClient(transport=httpx.MockTransport(handler), base_url="https://tcgdex.test")
    cache: TTLCache[Card | None] = TTLCache(ttl_seconds=60)
    return TcgdexClient(http, cache, retry_delays=(0, 0))


@pytest.fixture
def requests() -> list[httpx.Request]:
    return []


@pytest.fixture
def tcgdex(requests: list[httpx.Request]) -> TcgdexClient:
    return make_client(tcgdex_handler(requests))


class TestClient:
    @pytest.mark.anyio
    async def test_get_card_is_cached(self, tcgdex: TcgdexClient, requests: list[httpx.Request]) -> None:
        assert (await tcgdex.get_card("base1-4") or {})["name"] == "Charizard"
        await tcgdex.get_card("base1-4")
        assert len(requests) == 1

    @pytest.mark.anyio
    async def test_missing_card_is_none_and_cached(self, tcgdex: TcgdexClient, requests: list[httpx.Request]) -> None:
        assert await tcgdex.get_card("nope") is None
        assert await tcgdex.get_card("nope") is None
        assert len(requests) == 1

    @pytest.mark.anyio
    async def test_server_error_is_upstream_error(self, tcgdex: TcgdexClient) -> None:
        with pytest.raises(UpstreamError):
            await tcgdex.get_card("boom")

    @pytest.mark.anyio
    async def test_network_error_is_upstream_error(self) -> None:
        def down(_: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError("no route")

        with pytest.raises(UpstreamError):
            await make_client(down).search("Pikachu")

    @pytest.mark.anyio
    async def test_search_passes_params(self, tcgdex: TcgdexClient, requests: list[httpx.Request]) -> None:
        await tcgdex.search("Charizard", "4")
        assert dict(requests[0].url.params) == {"name": "Charizard", "localId": "4"}

    @pytest.mark.anyio
    async def test_search_non_list_is_empty(self) -> None:
        client = make_client(lambda _: httpx.Response(200, json={"unexpected": True}))
        assert await client.search("x") == []


class TestPricing:
    def test_parse_full_card(self) -> None:
        p = parse_price("base1-4", CHARIZARD)
        assert p.name == "Charizard"
        assert p.set_name == "Base Set"
        assert p.image == "https://assets.tcgdex.net/en/base/base1/4/high.webp"
        tcg, cm = p.raw
        assert (tcg.source, tcg.currency, tcg.market, tcg.variant) == (
            "TCGplayer (via TCGdex)",
            "USD",
            1000,
            "holofoil",
        )
        assert (cm.currency, cm.market, cm.low) == ("EUR", 400, 50)
        assert p.notes == []
        assert p.graded is None  # graded додає CardPriceService

    def test_parse_card_without_prices(self) -> None:
        p = parse_price("x", {"name": "X"})
        assert p.raw == []
        assert p.image is None
        assert p.notes == [NO_PRICES_NOTE]

    def test_mid_price_fallback(self) -> None:
        p = parse_price("x", {"pricing": {"tcgplayer": {"normal": {"midPrice": 3}}}})
        assert p.raw[0].market == 3
        assert p.name == "x"

    @pytest.mark.anyio
    async def test_provider(self, tcgdex: TcgdexClient) -> None:
        provider = TcgdexPriceProvider(tcgdex)
        assert (await provider.get_price("base1-4")).raw[0].market == 1000
        with pytest.raises(NotFoundError):
            await provider.get_price("nope")


class TestCatalog:
    @pytest.mark.anyio
    async def test_exact_set_ranked_first(self, tcgdex: TcgdexClient) -> None:
        reading = CardReading(category="pokemon", name="Charizard", set_name="Base Set", number="4/102", confidence=1)
        candidates = await TcgdexCatalog(tcgdex).find_candidates(reading)
        assert [c.id for c in candidates] == ["base1-4", "ecard-6", "base2-4"]  # точний сет, далі новіші
        assert candidates[0].set_name == "Base Set"
        assert candidates[0].image == "https://img/base1/4/high.webp"

    @pytest.mark.anyio
    async def test_set_first_finds_card_by_number(self, tcgdex: TcgdexClient, requests: list[httpx.Request]) -> None:
        reading = CardReading(
            category="pokemon", name="Pikachu", set_name="30th Celebration", number="37/128", confidence=1
        )
        candidates = await TcgdexCatalog(tcgdex).find_candidates(reading)
        assert [c.id for c in candidates] == ["30th-037", "30th-023", "30th-149"]
        assert candidates[0].set_name == "30th Celebration"
        assert candidates[0].image == "https://img/30th/037/high.webp"
        assert [r.url.path for r in requests] == ["/sets", "/sets/30th"]  # пошук по всьому каталогу не знадобився

    @pytest.mark.anyio
    async def test_set_first_without_number_lists_set_by_number(self, tcgdex: TcgdexClient) -> None:
        reading = CardReading(category="pokemon", name="pikachu", set_name="30th celebration", confidence=0.5)
        candidates = await TcgdexCatalog(tcgdex).find_candidates(reading)
        assert [c.id for c in candidates] == ["30th-023", "30th-037", "30th-149"]

    @pytest.mark.anyio
    async def test_sets_list_is_cached(self, tcgdex: TcgdexClient, requests: list[httpx.Request]) -> None:
        catalog = TcgdexCatalog(tcgdex)
        reading = CardReading(category="pokemon", name="Pikachu", set_name="30th Celebration", confidence=1)
        await catalog.find_candidates(reading)
        await catalog.find_candidates(reading)
        assert [r.url.path for r in requests].count("/sets") == 1

    @pytest.mark.anyio
    async def test_name_not_in_set_falls_back_to_search(self, tcgdex: TcgdexClient) -> None:
        reading = CardReading(category="pokemon", name="Charizard", set_name="30th Celebration", confidence=1)
        candidates = await TcgdexCatalog(tcgdex).find_candidates(reading)
        assert {c.id for c in candidates} == {"base1-4", "base2-4", "ecard-6"}

    @pytest.mark.anyio
    async def test_missing_set_falls_back_to_search(self, tcgdex: TcgdexClient) -> None:
        reading = CardReading(category="pokemon", name="Charizard", set_name="Celebrations", confidence=1)
        assert await TcgdexCatalog(tcgdex).find_candidates(reading)

    @pytest.mark.anyio
    async def test_sets_down_falls_back_to_search(self, requests: list[httpx.Request]) -> None:
        inner = tcgdex_handler(requests)

        def handle(request: httpx.Request) -> httpx.Response:
            return httpx.Response(500) if request.url.path == "/sets" else inner(request)

        reading = CardReading(category="pokemon", name="Charizard", set_name="Base Set", confidence=1)
        candidates = await TcgdexCatalog(make_client(handle)).find_candidates(reading)
        assert [c.id for c in candidates] == [i["id"] for i in SEARCH]  # без сетів — порядок пошуку
        assert candidates[0].set_name is None

    @pytest.mark.parametrize(
        ("wanted", "ids"),
        [
            ("30th Celebration", ["30th"]),
            ("30TH", ["30th", "30th-c"]),
            ("Celebration", ["cel25", "30th"]),
            ("Jungle", []),
            ("ab", []),
        ],
    )
    def test_match_sets(self, wanted: str, ids: list[str]) -> None:
        assert match_sets(SETS, wanted) == ids

    @pytest.mark.parametrize(
        ("got", "wanted", "same"),
        [("037", "37", True), ("TG05", "tg05", True), ("038", "37", False), ("037", None, False), (None, "37", False)],
    )
    def test_same_number(self, got: str | None, wanted: str | None, same: bool) -> None:
        assert same_number(got, wanted) is same

    def test_number_key_and_normalize(self) -> None:
        assert sorted(["149", "TG05", "023"], key=number_key) == ["023", "149", "TG05"]
        assert normalize("  Pokémon   GO! ") == "pokémon go"

    @pytest.mark.anyio
    async def test_without_set_newest_sets_first(self, tcgdex: TcgdexClient, requests: list[httpx.Request]) -> None:
        reading = CardReading(category="pokemon", name="Charizard", confidence=1)
        candidates = await TcgdexCatalog(tcgdex).find_candidates(reading, limit=2)
        assert [c.id for c in candidates] == ["ecard-6", "base2-4", "base1-4"]  # без номера — до 15, не до limit
        assert [c.set_name for c in candidates] == ["Expedition Base Set", "Base Set 2", "Base Set"]
        assert [r.url.path for r in requests] == ["/cards", "/sets"]  # деталі кожної картки не потрібні

    @pytest.mark.anyio
    async def test_hp_narrows_search_without_number(self, tcgdex: TcgdexClient, requests: list[httpx.Request]) -> None:
        reading = CardReading(category="pokemon", name="Charizard", hp=120, confidence=1)
        candidates = await TcgdexCatalog(tcgdex).find_candidates(reading)
        assert [c.id for c in candidates] == ["base1-4"]
        assert dict(requests[0].url.params) == {"name": "Charizard", "hp": "eq:120"}

    @pytest.mark.anyio
    async def test_hp_finds_nothing_falls_back_to_name(self, tcgdex: TcgdexClient) -> None:
        reading = CardReading(category="pokemon", name="Charizard", hp=999, confidence=1)
        assert len(await TcgdexCatalog(tcgdex).find_candidates(reading)) == len(SEARCH)

    @pytest.mark.anyio
    async def test_number_found_keeps_short_list(self, tcgdex: TcgdexClient) -> None:
        reading = CardReading(category="pokemon", name="Charizard", number="4/102", confidence=1)
        assert len(await TcgdexCatalog(tcgdex).find_candidates(reading, limit=2)) == 2

    @pytest.mark.anyio
    async def test_retries_by_name_when_number_finds_nothing(
        self, tcgdex: TcgdexClient, requests: list[httpx.Request]
    ) -> None:
        reading = CardReading(category="pokemon", name="Charizard", number="999/102", confidence=1)
        assert await TcgdexCatalog(tcgdex).find_candidates(reading)
        assert [dict(r.url.params) for r in requests if r.url.path == "/cards"] == [
            {"name": "Charizard", "localId": "999"},
            {"name": "Charizard"},
        ]

    @pytest.mark.anyio
    async def test_sports_cards_not_supported_yet(self, tcgdex: TcgdexClient, requests: list[httpx.Request]) -> None:
        reading = CardReading(category="sports", name="Michael Jordan", confidence=1)
        assert await TcgdexCatalog(tcgdex).find_candidates(reading) == []
        assert requests == []

    @pytest.mark.parametrize(
        ("number", "expected"),
        [("4/102", "4"), ("025", "025"), (" 7 / 30", "7"), ("", None), (None, None), ("/5", None)],
    )
    def test_local_number(self, number: str | None, expected: str | None) -> None:
        assert local_number(number) == expected

    @pytest.mark.parametrize(
        ("got", "wanted", "rank"),
        [
            ("Base Set", "base set", 0),
            ("Base Set 2", "Base Set", 1),
            ("Jungle", "Base Set", 2),
            (None, "Base Set", 2),
            ("Base Set", None, 2),
        ],
    )
    def test_set_match_rank(self, got: str | None, wanted: str | None, rank: int) -> None:
        assert set_match_rank(got, wanted) == rank


JA_SETS = [{"id": "SV3", "name": "黒炎の支配者"}, {"id": "SV9", "name": "バトルパートナーズ"}]
JA_SET_SV9 = {
    "id": "SV9",
    "name": "バトルパートナーズ",
    "cards": [
        {"id": "SV9-126", "localId": "126", "name": "リーリエのピッピex"},
        {"id": "SV9-033", "localId": "033", "name": "リーリエのピッピex", "image": "https://img/ja/SV9/033"},
        {"id": "SV9-001", "localId": "001", "name": "フシギダネ"},
    ],
}
JA_CARD = {
    "id": "SV3-065",
    "localId": "065",
    "name": "キラフロルex",
    "image": "https://img/ja/SV3/065",
    "set": {"name": "黒炎の支配者"},
    "pricing": {"cardmarket": {"unit": "EUR", "updated": "2026-12-04", "low": 0.02, "trend": 0.14}, "tcgplayer": None},
}
JA_SEARCH = [{"id": "SV3-065", "localId": "065", "name": "キラフロルex", "image": "https://img/ja/SV3/065"}]


def ja_handler(requests: list[httpx.Request]) -> Handler:
    """Японський каталог живе під /ja, англійський — як у tcgdex_handler."""
    english = tcgdex_handler(requests)

    def handle(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if not path.startswith("/ja"):
            return english(request)
        requests.append(request)
        found: Any = {"/ja/sets": JA_SETS, "/ja/sets/SV9": JA_SET_SV9, "/ja/cards/SV3-065": JA_CARD}.get(path)
        if path == "/ja/cards":
            found = JA_SEARCH if request.url.params.get("name") == "キラフロルex" else []
        return httpx.Response(200, json=found) if found is not None else httpx.Response(404)

    return handle


def ja_clients(requests: list[httpx.Request]) -> tuple[TcgdexClient, TcgdexClient]:
    """Англійський і японський клієнти, як у container.py: спільний HTTP, окремі кеші."""
    http = httpx.AsyncClient(transport=httpx.MockTransport(ja_handler(requests)), base_url="https://tcgdex.test")
    en = TcgdexClient(http, TTLCache(ttl_seconds=60), retry_delays=())
    return en, TcgdexClient(http, TTLCache(ttl_seconds=60), "https://tcgdex.test/ja/", retry_delays=())


def ja_catalog(requests: list[httpx.Request]) -> TcgdexCatalog:
    en, ja = ja_clients(requests)
    return TcgdexCatalog(en, japanese=TcgdexCatalog(ja, lang="ja"))


class TestJapaneseCatalog:
    @pytest.mark.anyio
    async def test_set_code_finds_japanese_card(self, requests: list[httpx.Request]) -> None:
        reading = CardReading(
            category="pokemon", name="リーリエのピッピex", set_code="sv9", number="033/100", language="ja", confidence=1
        )
        candidates = await ja_catalog(requests).find_candidates(reading)
        assert [(c.id, c.lang) for c in candidates] == [("SV9-033", "ja"), ("SV9-126", "ja")]
        assert candidates[0].set_name == "バトルパートナーズ"
        assert candidates[0].image == "https://img/ja/SV9/033/high.webp"
        assert [r.url.path for r in requests] == ["/ja/sets", "/ja/sets/SV9"]

    @pytest.mark.anyio
    async def test_japanese_name_without_set_searches_japanese_catalog(self, requests: list[httpx.Request]) -> None:
        reading = CardReading(category="pokemon", name="キラフロル ex", number="065/108", confidence=1)
        candidates = await ja_catalog(requests).find_candidates(reading)
        assert [(c.id, c.lang, c.set_name) for c in candidates] == [("SV3-065", "ja", "黒炎の支配者")]

    @pytest.mark.anyio
    async def test_not_in_japanese_catalog_falls_back_to_english_name(self, requests: list[httpx.Request]) -> None:
        reading = CardReading(
            category="pokemon", name="リザードン", name_en="Charizard", language="ja", number="4/102", confidence=1
        )
        candidates = await ja_catalog(requests).find_candidates(reading)
        assert candidates
        assert {c.lang for c in candidates} == {"en"}
        assert [r.url.params["name"] for r in requests if r.url.path == "/cards"] == ["Charizard"]

    @pytest.mark.anyio
    async def test_japanese_name_without_english_name_gives_nothing(self, requests: list[httpx.Request]) -> None:
        reading = CardReading(category="pokemon", name="リザードン", confidence=1)
        assert await ja_catalog(requests).find_candidates(reading) == []
        assert all(r.url.path.startswith("/ja") for r in requests)

    @pytest.mark.anyio
    async def test_english_card_skips_japanese_catalog(self, requests: list[httpx.Request]) -> None:
        reading = CardReading(category="pokemon", name="Charizard", number="4/102", confidence=1)
        assert await ja_catalog(requests).find_candidates(reading)
        assert not any(r.url.path.startswith("/ja") for r in requests)

    @pytest.mark.parametrize(
        ("name", "language", "expected"),
        [("キラフロルex", None, True), ("Clefairy ex", "JA", True), ("Pikachu", "en", False), ("Pikachu", None, False)],
    )
    def test_is_japanese_card(self, name: str, language: str | None, expected: bool) -> None:
        assert is_japanese_card(CardReading(category="pokemon", name=name, language=language, confidence=1)) is expected


class TestJapanesePrices:
    @pytest.mark.anyio
    async def test_card_missing_in_english_is_priced_from_japanese(self, requests: list[httpx.Request]) -> None:
        provider = TcgdexPriceProvider(*ja_clients(requests), eur_usd_rate=1.5)
        price = await provider.get_price("SV3-065")
        assert price.lang == "ja"
        assert price.name == "キラフロルex"
        assert price.set_name == "黒炎の支配者"
        # Для портфеля в USD — орієнтовна ціна за курсом, із підписаним джерелом.
        assert [(p.currency, p.market, p.low) for p in price.raw] == [("EUR", 0.14, 0.02), ("USD", 0.21, 0.03)]
        assert price.raw[1].source == "Cardmarket (via TCGdex), EUR→USD"
        assert [r.url.path for r in requests] == ["/cards/SV3-065", "/ja/cards/SV3-065"]
        assert (await provider.get_price("base1-4")).lang == "en"
        with pytest.raises(NotFoundError):
            await provider.get_price("nope")

    @pytest.mark.anyio
    async def test_japanese_card_skips_graded_source(self, requests: list[httpx.Request]) -> None:
        graded = FakeGradedPrices()
        price = await CardPriceService(TcgdexPriceProvider(*ja_clients(requests)), graded).get_price("SV3-065")
        assert [p.currency for p in price.raw] == ["EUR"]  # курс 0 — не перераховуємо
        assert price.graded is None
        assert price.notes == [GRADED_JAPANESE_NOTE]
        assert graded.calls == []


def test_usd_from_eur_keeps_existing_usd() -> None:
    raw = parse_price("base1-4", CHARIZARD).raw
    assert usd_from_eur(raw, 1.2) == []


@pytest.mark.anyio
async def test_transient_503_is_retried() -> None:
    statuses = iter([503, 502, 200])
    calls: list[str] = []

    def flaky(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        status = next(statuses)
        return httpx.Response(status, json=CHARIZARD) if status == 200 else httpx.Response(status)

    card = await make_client(flaky).get_card("base1-4")
    assert card is not None
    assert card["name"] == "Charizard"
    assert len(calls) == 3


@pytest.mark.anyio
async def test_persistent_503_is_upstream_error_after_retries() -> None:
    calls: list[str] = []

    def down(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        return httpx.Response(503)

    with pytest.raises(UpstreamError, match="503"):
        await make_client(down).get_card("base1-4")
    assert len(calls) == 3  # перша спроба + 2 повтори

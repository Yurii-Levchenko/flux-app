"""PokemonPriceTracker: клієнт, вибір цін PSA, кеш, CardPriceService — без мережі (httpx.MockTransport).

Фікстура — скорочена справжня відповідь /api/v2/cards?includeEbay=true для Base Set Charizard (03.12.2026).
"""

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest

from app.container import _graded_prices
from app.core.cache import TTLCache
from app.core.config import Settings
from app.core.errors import NotFoundError, UpstreamError
from app.integrations.pokemonpricetracker import PokemonPriceTrackerClient
from app.services.graded_prices import PokemonPriceTrackerGradedProvider, grade_price, match_card, parse_graded
from app.services.ports import GradedPrices
from app.services.pricing import (
    GRADED_NOT_CONFIGURED_NOTE,
    GRADED_NOT_FOUND_NOTE,
    GRADED_UNAVAILABLE_NOTE,
    CardPriceService,
)
from tests.fakes import FakeGradedPrices, FakePrices

FIXTURE: dict[str, Any] = json.loads(
    (Path(__file__).parents[1] / "fixtures" / "pokemonpricetracker_charizard.json").read_text(encoding="utf-8")
)
CHARIZARD: dict[str, Any] = FIXTURE["data"][0]
BASE_URL = "https://ppt.test/api/v2"

Handler = Callable[[httpx.Request], httpx.Response]


def make_client(handler: Handler) -> PokemonPriceTrackerClient:
    http = httpx.AsyncClient(transport=httpx.MockTransport(handler), base_url="https://tcgdex.test")
    return PokemonPriceTrackerClient(http, "secret-key", BASE_URL + "/")


def make_provider(handler: Handler) -> PokemonPriceTrackerGradedProvider:
    cache: TTLCache[GradedPrices | None] = TTLCache(ttl_seconds=86400)
    return PokemonPriceTrackerGradedProvider(make_client(handler), cache)


def ok(requests: list[httpx.Request], body: Any = FIXTURE) -> Handler:
    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=body)

    return handle


class TestClient:
    @pytest.mark.anyio
    async def test_request_shape(self) -> None:
        requests: list[httpx.Request] = []
        cards = await make_client(ok(requests)).search_cards("Charizard", "Base Set")
        assert cards[0]["externalCatalogId"] == "base1-4"
        (req,) = requests
        # Абсолютна адреса джерела, а не base_url спільного клієнта (TCGdex).
        assert str(req.url).startswith("https://ppt.test/api/v2/cards?")
        assert req.headers["Authorization"] == "Bearer secret-key"
        assert dict(req.url.params) == {"search": "Charizard", "set": "Base Set", "limit": "1", "includeEbay": "true"}

    @pytest.mark.anyio
    @pytest.mark.parametrize(
        ("status", "message"),
        [
            (401, "відхилило ключ"),
            (403, "відхилило ключ"),
            (429, "Вичерпано ліміт"),
            (500, r"помилкою \(500\)"),
        ],
    )
    async def test_http_errors(self, status: int, message: str) -> None:
        client = make_client(lambda _: httpx.Response(status, json={"error": "x"}))
        with pytest.raises(UpstreamError, match=message):
            await client.search_cards("Charizard", "Base Set")

    @pytest.mark.anyio
    async def test_network_error(self) -> None:
        def handle(request: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError("down", request=request)

        with pytest.raises(UpstreamError, match="недоступне"):
            await make_client(handle).search_cards("Charizard", "Base Set")

    @pytest.mark.anyio
    @pytest.mark.parametrize("body", [[], {"data": None}, {"data": ["x", {"name": "ok"}]}])
    async def test_unexpected_body(self, body: Any) -> None:
        cards = await make_client(ok([], body)).search_cards("Charizard", "Base Set")
        assert cards in ([], [{"name": "ok"}])


class TestParsing:
    def test_parse_real_response(self) -> None:
        graded = parse_graded(CHARIZARD)
        assert graded is not None
        assert graded.prices == {"PSA 9": 2560.0, "PSA 10": 7273.13}
        assert graded.source == "PokemonPriceTracker"
        assert graded.updated == "2026-12-03T00:18:45.058Z"
        assert graded.low_confidence == ("PSA 10",)  # 40 продажів за 90 днів

    def test_price_fallbacks(self) -> None:
        assert grade_price({"smartMarketPrice": {"price": 10}, "medianPrice": 5}) == 10
        assert grade_price({"smartMarketPrice": None, "marketPriceMedian7Day": 7.257, "medianPrice": 5}) == 7.26
        assert grade_price({"marketPriceMedian7Day": None, "medianPrice": 5}) == 5
        assert grade_price({"medianPrice": 0}) is None
        assert grade_price({}) is None

    def test_no_psa_9_or_10(self) -> None:
        assert parse_graded({"ebay": {"salesByGrade": {"psa8": {"medianPrice": 100}}}}) is None
        assert parse_graded({"ebay": None}) is None
        assert parse_graded({"ebay": {"salesByGrade": {"psa9": "x", "psa10": {"medianPrice": None}}}}) is None

    def test_only_one_grade(self) -> None:
        graded = parse_graded({"ebay": {"salesByGrade": {"psa9": {"medianPrice": 50}}}})
        assert graded is not None
        assert graded.prices == {"PSA 9": 50.0}
        assert graded.updated is None

    def test_match_card(self) -> None:
        other = {**CHARIZARD, "externalCatalogId": "base2-4"}
        assert match_card([other, CHARIZARD], "base1-4", "Charizard") is CHARIZARD
        assert match_card([other], "base1-4", "Charizard") is None
        no_id = {"name": "charizard"}
        assert match_card([no_id], "base1-4", "Charizard") is no_id
        assert match_card([{"name": "Blastoise"}], "base1-4", "Charizard") is None


class TestProvider:
    @pytest.mark.anyio
    async def test_cached_for_a_day(self) -> None:
        requests: list[httpx.Request] = []
        provider = make_provider(ok(requests))
        first = await provider.get_graded("base1-4", "Charizard", "Base Set")
        second = await provider.get_graded("base1-4", "Charizard", "Base Set")
        assert first == second
        assert first is not None
        assert first.prices["PSA 10"] == 7273.13
        assert len(requests) == 1  # другий раз — з кешу, без кредитів

    @pytest.mark.anyio
    async def test_other_card_is_none_and_cached(self) -> None:
        requests: list[httpx.Request] = []
        provider = make_provider(ok(requests))
        assert await provider.get_graded("base2-4", "Charizard", "Base Set 2") is None
        assert await provider.get_graded("base2-4", "Charizard", "Base Set 2") is None
        assert len(requests) == 1

    @pytest.mark.anyio
    async def test_without_set_no_request(self) -> None:
        requests: list[httpx.Request] = []
        assert await make_provider(ok(requests)).get_graded("x-1", "Charizard", None) is None
        assert requests == []

    @pytest.mark.anyio
    async def test_errors_not_cached(self) -> None:
        calls = {"n": 0}

        def handle(_: httpx.Request) -> httpx.Response:
            calls["n"] += 1
            return httpx.Response(503) if calls["n"] == 1 else httpx.Response(200, json=FIXTURE)

        provider = make_provider(handle)
        with pytest.raises(UpstreamError):
            await provider.get_graded("base1-4", "Charizard", "Base Set")
        assert await provider.get_graded("base1-4", "Charizard", "Base Set") is not None


class TestCardPriceService:
    @pytest.mark.anyio
    async def test_with_graded(self) -> None:
        price = await CardPriceService(FakePrices(), FakeGradedPrices()).get_price("base1-4")
        assert price.graded == {"PSA 9": 2560.0, "PSA 10": 7273.13}
        assert price.raw[0].market == 1000
        assert any("PokemonPriceTracker" in n and "eBay" in n and "2026-12-03" in n for n in price.notes)
        assert any("PSA 10" in n and "мало продажів" in n for n in price.notes)

    @pytest.mark.anyio
    async def test_without_source(self) -> None:
        price = await CardPriceService(FakePrices(), None).get_price("base1-4")
        assert price.graded is None
        assert price.notes == [GRADED_NOT_CONFIGURED_NOTE]

    @pytest.mark.anyio
    async def test_source_down(self) -> None:
        price = await CardPriceService(FakePrices(), FakeGradedPrices(broken=True)).get_price("base1-4")
        assert price.graded is None
        assert price.notes == [GRADED_UNAVAILABLE_NOTE]

    @pytest.mark.anyio
    async def test_no_graded_for_card(self) -> None:
        graded = FakeGradedPrices()
        price = await CardPriceService(FakePrices(), graded).get_price("sv1-1")
        assert price.graded is None
        assert price.notes == [GRADED_NOT_FOUND_NOTE]
        assert graded.calls == ["sv1-1"]

    @pytest.mark.anyio
    async def test_high_confidence_no_warning(self) -> None:
        graded = FakeGradedPrices(prices={"base1-4": GradedPrices(prices={"PSA 9": 1.0}, source="PokemonPriceTracker")})
        price = await CardPriceService(FakePrices(), graded).get_price("base1-4")
        assert len(price.notes) == 1
        assert "оновлено" not in price.notes[0]

    @pytest.mark.anyio
    async def test_card_not_found_skips_graded(self) -> None:
        graded = FakeGradedPrices()
        with pytest.raises(NotFoundError):
            await CardPriceService(FakePrices(), graded).get_price("nope")
        assert graded.calls == []


class TestContainer:
    def test_no_key_no_provider(self) -> None:
        settings = Settings(_env_file=None, pokemonpricetracker_api_key=None)  # type: ignore[call-arg]
        assert _graded_prices(settings, httpx.AsyncClient()) is None

    def test_key_builds_provider(self) -> None:
        settings = Settings(_env_file=None, pokemonpricetracker_api_key="k")  # type: ignore[call-arg]
        assert isinstance(_graded_prices(settings, httpx.AsyncClient()), PokemonPriceTrackerGradedProvider)

    def test_cache_ttl_at_least_a_day(self) -> None:
        with pytest.raises(ValueError, match="86400"):
            Settings(graded_price_cache_ttl_seconds=3600)

"""Скан інших ігор і спорту: пошук кандидатів у JustTCG і CardSight AI, вибір каталогу за категорією.

Без мережі (httpx.MockTransport). Форма відповідей — як у справжніх запитах 06.12.2026:
JustTCG /v1/cards?game=one-piece-card-game&q=Shanks&number=OP01-120, CardSight /v1/catalog/cards?name=…&number=….
"""

from typing import Any

import httpx
import pytest

from app.core.errors import UpstreamError
from app.integrations.cardsight import CardSightClient
from app.integrations.justtcg import JustTcgClient
from app.schemas import CardReading, CatalogCandidate
from app.services.scan_catalog import ScanCatalog
from app.services.sports_catalog import (
    CardSightCatalog,
    line_match,
    players_match,
    release_query,
    split_players,
    sports_number,
)
from app.services.tcg_catalogs import JustTcgCatalog, justtcg_number, same_text
from tests.fakes import FakeCatalog
from tests.unit.test_catalog_sources import DAY, JT_CARDS, Handler, http


def reading(category: str, name: str, number: str | None = None, **extra: Any) -> CardReading:
    return CardReading.model_validate(
        {"category": category, "name": name, "number": number, "confidence": 0.9, **extra}
    )


def jt_item(uuid: str, name: str, number: str, set_name: str) -> dict[str, Any]:
    variant = {"condition": "Near Mint", "printing": "Normal", "language": "English", "price": 10.0}
    return {"uuid": uuid, "name": name, "number": number, "set_name": set_name, "variants": [variant]}


SHANKS_RESULTS = {
    "data": [
        jt_item("prb-reprint", "Shanks (OP01-120) (Reprint)", "OP01-120", "PRB01: Premium Booster -The Best-"),
        jt_item("op01-parallel", "Shanks (Parallel)", "OP01-120", "OP01: Romance Dawn"),
        jt_item("op01-base", "Shanks", "OP01-120", "OP01: Romance Dawn"),
        JT_CARDS["data"][0],  # бустер-бокс — Sealed, у кандидати не йде
    ],
    "meta": {"hasMore": False},
}


def by_params(answers: list[tuple[dict[str, str], Any]], requests: list[httpx.Request]) -> Handler:
    """Відповідь за параметрами запиту: перший збіг усіх пар; інакше — порожній список."""

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        for params, body in answers:
            if all(request.url.params.get(k) == v for k, v in params.items()) and (
                "number" in params or "number" not in request.url.params
            ):
                return body if isinstance(body, httpx.Response) else httpx.Response(200, json=body)
        return httpx.Response(200, json={"data": [], "cards": []})

    return handle


def justtcg(handler: Handler, category: str = "onepiece") -> JustTcgCatalog:
    client = JustTcgClient(http(handler), "jt-key", "https://jt.test/v1")
    return JustTcgCatalog(client, category, page_size=20, ttl_seconds=DAY, max_entries=100)  # type: ignore[arg-type]


class TestJustTcgScan:
    @pytest.mark.anyio
    async def test_name_and_number_ranked_and_prices_cached(self) -> None:
        requests: list[httpx.Request] = []
        catalog = justtcg(by_params([({"q": "Shanks", "number": "OP01-120"}, SHANKS_RESULTS)], requests))
        found = await catalog.find_candidates(reading("onepiece", "Shanks", "op01-120", set_name="Romance Dawn"))
        # Той самий номер у всіх; далі — сет з фото, далі — точна назва без «(Parallel)».
        assert [c.id for c in found] == ["op01-base", "op01-parallel", "prb-reprint"]
        assert {c.category for c in found} == {"onepiece"}
        (req,) = requests
        assert dict(req.url.params) == {
            "game": "one-piece-card-game",
            "q": "Shanks",
            "limit": "20",
            "number": "OP01-120",
        }
        # Ціна прийшла разом з пошуком: екран картки не витрачає ще один запит.
        price = await catalog.get_price("op01-base")
        assert price.raw[0].market == 10.0
        await catalog.find_candidates(reading("onepiece", "Shanks", "OP01-120"))
        assert len(requests) == 1  # другий скан тієї ж картки — з кешу

    @pytest.mark.anyio
    async def test_falls_back_to_name_only(self) -> None:
        requests: list[httpx.Request] = []
        many = {"data": [jt_item(f"bolt-{i}", "Lightning Bolt", str(i), f"Set {i}") for i in range(15)]}
        catalog = justtcg(by_params([({"q": "Lightning Bolt"}, many)], requests), "magic")
        found = await catalog.find_candidates(reading("magic", "Lightning Bolt", "999/274"))
        assert [r.url.params.get("number") for r in requests] == ["999", None]  # номер — без «/274»
        assert len(found) == 5  # номер прочитався (хоч і невдало) — звичайний ліміт

    @pytest.mark.anyio
    async def test_unreadable_number_shows_more(self) -> None:
        many = {"data": [jt_item(f"bolt-{i}", "Lightning Bolt", str(i), f"Set {i}") for i in range(15)]}
        catalog = justtcg(by_params([({"q": "Lightning Bolt"}, many)], []), "magic")
        assert len(await catalog.find_candidates(reading("magic", "Lightning Bolt"))) == 10

    @pytest.mark.anyio
    async def test_english_name_for_foreign_cards_and_empty_name(self) -> None:
        requests: list[httpx.Request] = []
        catalog = justtcg(by_params([], requests))
        await catalog.find_candidates(reading("onepiece", "シャンクス", name_en="Shanks"))
        assert requests[0].url.params["q"] == "Shanks"
        assert await catalog.find_candidates(reading("onepiece", "  ")) == []

    @pytest.mark.anyio
    async def test_upstream_error_propagates(self) -> None:
        catalog = justtcg(lambda _: httpx.Response(429, json={}))
        with pytest.raises(UpstreamError):  # ScanService покаже скан без кандидатів
            await catalog.find_candidates(reading("onepiece", "Shanks", "OP01-120"))

    @pytest.mark.parametrize(
        ("category", "raw", "expected"),
        [
            ("onepiece", " op01-120 ", "OP01-120"),
            ("yugioh", "LOB-EN001", "LOB-EN001"),
            ("magic", "157/274", "157"),
            ("lorcana", "#037/204", "37"),
            ("magic", "000", "0"),
            ("magic", "/274", None),
            ("magic", None, None),
        ],
    )
    def test_number(self, category: str, raw: str | None, expected: str | None) -> None:
        assert justtcg_number(category, raw) == expected  # type: ignore[arg-type]

    def test_same_text(self) -> None:
        assert same_text("Romance Dawn", "OP01: Romance Dawn")
        assert not same_text(None, "OP01")
        assert not same_text("Azure Sea", "Romance Dawn")


def cs_card(card_id: str, name: str, number: str, *, year: str, release: str, subset: str) -> dict[str, Any]:
    return {
        "id": card_id,
        "name": name,
        "number": number,
        "releaseYear": year,
        "releaseName": release,
        "setName": subset,
    }


WEMBY_RESULTS = {
    "cards": [
        cs_card(
            "triple",
            "Amen Thompson/Ausar Thompson/Victor Wembanyama",
            "2",
            year="2023-24",
            release="Panini Immaculate",
            subset="Triple",
        ),
        cs_card(
            "refractor",
            "Victor Wembanyama",
            "2",
            year="2023",
            release="Panini Prizm Draft Picks",
            subset="Silver Prizm",
        ),
        cs_card("base", "Victor Wembanyama", "2", year="2023", release="Panini Prizm Draft Picks", subset="Base Set"),
        cs_card("other-year", "Victor Wembanyama", "2", year="2025", release="Topps Chrome", subset="Base Set"),
        {"name": "no id"},
    ],
    "total_count": 4,
}


def cardsight(handler: Handler) -> CardSightCatalog:
    client = CardSightClient(http(handler), "cs-key", "https://cs.test")
    return CardSightCatalog(client, page_size=20, ttl_seconds=DAY, max_entries=100, request_gap=0)


def cs_handler(answers: list[tuple[dict[str, str], Any]], requests: list[httpx.Request]) -> Handler:
    """Пошук — за параметрами; фото є лише в базової картки."""
    search = by_params(answers, requests)

    def handle(request: httpx.Request) -> httpx.Response:
        if request.url.path.startswith("/v1/images/"):
            found = request.url.path.endswith("/base")
            return httpx.Response(200, content=b"jpeg") if found else httpx.Response(404)
        return search(request)

    return handle


def cs_handler_from(search: Handler) -> Handler:
    """Пошук — заданим обробником; фото немає."""

    def handle(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404) if request.url.path.startswith("/v1/images/") else search(request)

    return handle


class TestCardSightScan:
    @pytest.mark.anyio
    async def test_ranked_exact_name_year_line_base(self) -> None:
        requests: list[httpx.Request] = []
        catalog = cardsight(cs_handler([({"name": "Victor Wembanyama", "number": "2"}, WEMBY_RESULTS)], requests))
        found = await catalog.find_candidates(
            reading("sports", "Victor Wembanyama", "#2", year=2023, set_name="Prizm Draft Picks")
        )
        assert [c.id for c in found] == ["base", "refractor", "other-year", "triple"]
        assert found[0].set_name == "2023 Panini Prizm Draft Picks · Base Set"
        assert found[0].image == "/images/sports/base"
        assert found[1].image == "/images/sports/refractor"  # не перевіряємо наперед — заглушка в застосунку
        assert {c.category for c in found} == {"sports"}
        searches = [dict(r.url.params) for r in requests if r.url.path == "/v1/catalog/cards"]
        base = {"name": "Victor Wembanyama", "take": "20", "sort": "year", "order": "desc"}
        # Паралельно: ім'я + лінійка і ім'я + номер; новіші релізи першими.
        assert sorted(searches, key=str) == sorted(
            [{**base, "releaseName": "Prizm Draft Picks"}, {**base, "number": "2"}], key=str
        )
        assert requests[0].headers["X-API-Key"] == "cs-key"

    @pytest.mark.anyio
    async def test_one_query_limited_other_still_counts(self) -> None:
        def handle(request: httpx.Request) -> httpx.Response:
            if request.url.params.get("releaseName"):
                return httpx.Response(429)
            return httpx.Response(200, json=WEMBY_RESULTS)

        found = await cardsight(cs_handler_from(handle)).find_candidates(
            reading("sports", "Victor Wembanyama", "2", set_name="Prizm")
        )
        assert found  # 429 на запиті з лінійкою не обнуляє результат за номером

    @pytest.mark.anyio
    async def test_unexpected_error_is_raised(self) -> None:
        def handle(request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, content=b"not json")

        with pytest.raises(ValueError, match="Expecting value"):
            await cardsight(cs_handler_from(handle)).find_candidates(reading("sports", "X", "2", set_name="Prizm"))

    @pytest.mark.anyio
    async def test_multi_player_card(self) -> None:
        """Скан 06.12: «Cal Raleigh / Kyle Schwarber», Topps Heritage — у CardSight імена через «/» без пробілів."""
        leaders = {
            "cards": [
                cs_card("solo", "Cal Raleigh", "1", year="2026", release="Topps Heritage", subset="Base Set"),
                cs_card(
                    "leaders",
                    "Cal Raleigh/Kyle Schwarber (League Leaders)",
                    "3",
                    year="2026",
                    release="Topps Heritage",
                    subset="Base Set",
                ),
            ]
        }
        requests: list[httpx.Request] = []
        catalog = cardsight(cs_handler([({"releaseName": "Heritage"}, leaders)], requests))
        found = await catalog.find_candidates(
            reading("sports", "Cal Raleigh / Kyle Schwarber", set_name="Topps Heritage", year=2026)
        )
        assert [c.id for c in found] == ["leaders", "solo"]  # ті самі гравці — вище
        names = sorted(r.url.params["name"] for r in requests if r.url.path == "/v1/catalog/cards")
        assert names == ["Cal Raleigh", "Cal Raleigh/Kyle Schwarber"]  # паралельно: пара і перший гравець

    @pytest.mark.parametrize(
        ("raw", "expected"),
        [
            ("Cal Raleigh / Kyle Schwarber", ["Cal Raleigh", "Kyle Schwarber"]),
            ("Aaron Judge/Trea Turner (League Leaders)", ["Aaron Judge", "Trea Turner"]),
            ("  ", []),
            (None, []),
        ],
    )
    def test_split_players(self, raw: str | None, expected: list[str]) -> None:
        assert split_players(raw) == expected

    def test_players_match(self) -> None:
        assert players_match("Aaron Judge/Trea Turner (League Leaders)", ["Trea Turner", "Aaron Judge"]) == 0
        assert players_match("Aaron Judge/Trea Turner (League Leaders)", ["Aaron Judge"]) == 1
        assert players_match("Aaron Judge", ["Aaron Judge", "Trea Turner"]) == 2

    @pytest.mark.anyio
    async def test_line_from_photo_finds_new_release(self) -> None:
        """Скан 06.12: Cole Caufield, лінійка «MVP», без номера й року — має бути 2026-27 Upper Deck MVP #4."""
        mvp = {
            "cards": [
                cs_card(
                    "stickers", "Cole Caufield", "MVP-53", year="2026-27", release="Upper Deck MVP", subset="Stickers"
                ),
                cs_card("mvp-26", "Cole Caufield", "4", year="2026-27", release="Upper Deck MVP", subset="Base Set"),
                cs_card("mvp-25", "Cole Caufield", "193", year="2025-26", release="Upper Deck MVP", subset="Base Set"),
            ]
        }
        requests: list[httpx.Request] = []
        catalog = cardsight(cs_handler([({"name": "Cole Caufield", "releaseName": "MVP"}, mvp)], requests))
        found = await catalog.find_candidates(reading("sports", "Cole Caufield", set_name="MVP"))
        assert [c.id for c in found][:2] == ["mvp-26", "mvp-25"]  # Base Set, новіший — першим
        assert len([r for r in requests if r.url.path == "/v1/catalog/cards"]) == 1  # без номера — один запит

    @pytest.mark.anyio
    async def test_falls_back_to_name_only_and_caches(self) -> None:
        requests: list[httpx.Request] = []
        catalog = cardsight(cs_handler([({"name": "Victor Wembanyama"}, WEMBY_RESULTS)], requests))
        found = await catalog.find_candidates(reading("sports", "Victor Wembanyama", "RA-VW"))
        assert len(found) == 4
        await catalog.find_candidates(reading("sports", "Victor Wembanyama", "RA-VW"))
        searches = [r.url.params.get("number") for r in requests if r.url.path == "/v1/catalog/cards"]
        assert searches == ["RA-VW", None]  # другий скан — з кешу

    @pytest.mark.parametrize(
        ("line", "product", "expected"),
        [
            ("topps allen & ginter x", "topps allen & ginter x", 0),
            ("topps allen & ginter x", "topps allen & ginter", 1),
            ("prizm", "panini prizm", 1),
            ("topps chrome", "panini prizm", 2),
            ("", "panini prizm", 2),
        ],
    )
    def test_line_match(self, line: str, product: str, expected: int) -> None:
        assert line_match(line, product, f"2023 {product}") == expected

    @pytest.mark.anyio
    async def test_empty_name(self) -> None:
        assert await cardsight(cs_handler([], [])).find_candidates(reading("sports", " ")) == []

    @pytest.mark.parametrize(
        ("raw", "expected"),
        [
            ("MVP", "MVP"),
            ("2023 Topps Chrome", "Chrome"),
            ("Topps Finest", "Finest"),  # у CardSight реліз — «Finest»
            ("2026-27 Upper Deck MVP", "MVP"),
            ("Bowman", "Bowman"),
            ("2023", None),
            ("Base Set", None),
            (None, None),
        ],
    )
    def test_release_query(self, raw: str | None, expected: str | None) -> None:
        assert release_query(raw) == expected

    @pytest.mark.parametrize(
        ("raw", "expected"), [("#271", "271"), ("No. 2", "2"), ("RA-VW", "RA-VW"), ("#", None), (None, None)]
    )
    def test_number(self, raw: str | None, expected: str | None) -> None:
        assert sports_number(raw) == expected


class TestScanCatalog:
    @pytest.mark.anyio
    async def test_routes_by_category(self) -> None:
        pokemon = FakeCatalog([CatalogCandidate(id="base1-4", name="Charizard")])
        sports = FakeCatalog([CatalogCandidate(id="wemby", category="sports", name="Victor Wembanyama")])
        catalog = ScanCatalog(pokemon, {"sports": sports})
        assert [c.id for c in await catalog.find_candidates(reading("pokemon", "Charizard"))] == ["base1-4"]
        assert [c.id for c in await catalog.find_candidates(reading("sports", "Wemby"))] == ["wemby"]
        assert await catalog.find_candidates(reading("magic", "Lightning Bolt")) == []  # без ключа JustTCG
        assert await catalog.find_candidates(reading("other", "Garbage Pail Kids")) == []

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import deps
from app.services.pricing import GRADED_NOT_CONFIGURED_NOTE, GRADED_UNAVAILABLE_NOTE
from tests.fakes import FakeGradedPrices, FakePrices


def test_price(client: TestClient, fake_prices: FakePrices) -> None:
    r = client.get("/price/base1-4")
    assert r.status_code == 200
    assert r.json()["name"] == "Charizard"
    assert r.json()["raw"][0]["market"] == 1000.0


def test_price_not_found(client: TestClient, fake_prices: FakePrices) -> None:
    r = client.get("/price/nope")
    assert r.status_code == 404
    assert r.json()["detail"] == "Картку nope не знайдено"


def test_price_upstream_error(client: TestClient, fake_prices: FakePrices) -> None:
    fake_prices.broken.add("base1-4")
    assert client.get("/price/base1-4").status_code == 502


def test_price_with_graded(client: TestClient, fake_prices: FakePrices, fake_graded: FakeGradedPrices) -> None:
    body = client.get("/price/base1-4").json()
    assert body["graded"] == {"PSA 9": 2560.0, "PSA 10": 7273.13}
    assert "PokemonPriceTracker" in body["notes"][0]
    assert "eBay" in body["notes"][0]


def test_price_without_graded_source(client: TestClient, fake_prices: FakePrices) -> None:
    r = client.get("/price/base1-4")
    assert r.status_code == 200
    assert r.json()["graded"] is None
    assert r.json()["notes"] == [GRADED_NOT_CONFIGURED_NOTE]


def test_price_graded_source_down_is_not_500(
    client: TestClient, fake_prices: FakePrices, fake_graded: FakeGradedPrices
) -> None:
    fake_graded.broken = True
    r = client.get("/price/base1-4")
    assert r.status_code == 200
    assert r.json()["graded"] is None
    assert r.json()["notes"] == [GRADED_UNAVAILABLE_NOTE]
    assert r.json()["raw"][0]["market"] == 1000.0


class FakeSameArt:
    async def for_card(self, card_id: str, lang: str = "ja") -> tuple[str, str] | None:
        if lang == "en":
            return ("https://assets/ja/SV9/033/high.webp", "TCGdex (SV9 #033)") if card_id == "svp-1" else None
        return ("https://assets/ja/SV9/033/high.webp", "TCGdex (SV9 #033)") if card_id == "M2a-060" else None


def test_card_art(client: TestClient, app: FastAPI) -> None:
    app.dependency_overrides[deps.get_same_art] = FakeSameArt
    r = client.get("/card-art", params={"ids": "M2a-060,M2a-001,M2a-060"})
    assert r.status_code == 200
    assert r.json() == {
        "items": [{"id": "M2a-060", "image": "https://assets/ja/SV9/033/high.webp", "source": "TCGdex (SV9 #033)"}]
    }
    assert client.get("/card-art", params={"ids": ","}).json() == {"items": []}
    en = client.get("/card-art", params={"ids": "svp-1,M2a-060", "lang": "en"}).json()
    assert [i["id"] for i in en["items"]] == ["svp-1"]
    assert client.get("/card-art", params={"ids": "svp-1", "lang": "fr"}).status_code == 422


def test_card_art_rejects_bad_ids(client: TestClient, app: FastAPI) -> None:
    app.dependency_overrides[deps.get_same_art] = FakeSameArt
    assert client.get("/card-art", params={"ids": "../etc"}).status_code == 400
    too_many = ",".join(f"M2a-{i:03d}" for i in range(25))
    assert client.get("/card-art", params={"ids": too_many}).status_code == 400


def test_card_art_without_source(client: TestClient, app: FastAPI) -> None:
    app.dependency_overrides[deps.get_same_art] = lambda: None
    assert client.get("/card-art", params={"ids": "M2a-060"}).json() == {"items": []}

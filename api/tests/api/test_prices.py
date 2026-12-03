from fastapi.testclient import TestClient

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

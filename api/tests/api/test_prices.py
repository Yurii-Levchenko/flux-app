from fastapi.testclient import TestClient

from tests.fakes import FakePrices


def test_price(client: TestClient, fake_prices: FakePrices) -> None:
    r = client.get("/price/base1-4")
    assert r.status_code == 200
    assert r.json()["name"] == "Charizard"
    assert r.json()["raw"][0]["market"] == 1000.0


def test_price_not_found(client: TestClient, fake_prices: FakePrices) -> None:
    r = client.get("/price/nope")
    assert r.status_code == 404
    assert r.json() == {"detail": "Картку nope не знайдено"}


def test_price_upstream_error(client: TestClient, fake_prices: FakePrices) -> None:
    fake_prices.broken.add("base1-4")
    assert client.get("/price/base1-4").status_code == 502

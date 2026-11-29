from typing import Any

import httpx
from fastapi.testclient import TestClient

from tests.fakes import FakePrices

ALICE = {"X-User-Id": "alice-device-0001"}
BOB = {"X-User-Id": "bob-device-0002"}


def add(client: TestClient, card_id: str, headers: dict[str, str] = ALICE, **kw: Any) -> httpx.Response:
    return client.post("/portfolio/items", json={"card_id": card_id, **kw}, headers=headers)


def test_requires_user_header(client: TestClient, fake_prices: FakePrices) -> None:
    assert client.get("/portfolio").status_code == 401


def test_empty_portfolio(client: TestClient, fake_prices: FakePrices) -> None:
    assert client.get("/portfolio", headers=ALICE).json() == {
        "items": [],
        "total_value": 0,
        "total_cost": None,
        "pnl": None,
        "currency": "USD",
        "cards_count": 0,
        "unpriced_items": 0,
        "notes": [],
    }


def test_add_and_value_portfolio(client: TestClient, fake_prices: FakePrices) -> None:
    r = add(client, "base1-4", quantity=2, purchase_price=800)
    assert r.status_code == 201
    item = r.json()
    assert item["name"] == "Charizard"
    assert item["set_name"] == "Base Set"
    assert item["unit_value"] == 1000.0
    assert item["total_value"] == 2000.0
    assert item["pnl"] == 400.0  # 2000 − 800 × 2
    assert item["added_at"].endswith("+00:00")

    add(client, "sv1-1")  # без ціни купівлі
    p = client.get("/portfolio", headers=ALICE).json()
    assert p["total_value"] == 2000.1
    assert p["total_cost"] == 1600.0
    assert p["pnl"] == 400.0
    assert p["cards_count"] == 3
    assert p["unpriced_items"] == 0
    assert [i["card_id"] for i in p["items"]] == ["sv1-1", "base1-4"]  # нові зверху


def test_prices_fetched_once_per_card(client: TestClient, fake_prices: FakePrices) -> None:
    add(client, "base1-4")
    add(client, "base1-4", condition="graded", grade_company="PSA", grade="10")
    fake_prices.calls.clear()
    client.get("/portfolio", headers=ALICE)
    assert fake_prices.calls == ["base1-4"]


def test_unknown_card_404(client: TestClient, fake_prices: FakePrices) -> None:
    r = add(client, "nope-1")
    assert r.status_code == 404
    assert r.json() == {"detail": "Картку nope-1 не знайдено в каталозі"}


def test_add_validation(client: TestClient, fake_prices: FakePrices) -> None:
    assert add(client, "base1-4", quantity=0).status_code == 422
    assert add(client, "base1-4", condition="mint").status_code == 422
    assert add(client, "base1-4", purchase_price=-5).status_code == 422


def test_users_are_isolated(client: TestClient, fake_prices: FakePrices) -> None:
    item_id = add(client, "base1-4").json()["id"]
    assert client.get("/portfolio", headers=BOB).json()["items"] == []
    assert client.get(f"/portfolio/items/{item_id}", headers=BOB).status_code == 404
    assert client.delete(f"/portfolio/items/{item_id}", headers=BOB).status_code == 404
    assert client.patch(f"/portfolio/items/{item_id}", json={"quantity": 5}, headers=BOB).status_code == 404


def test_update_and_delete(client: TestClient, fake_prices: FakePrices) -> None:
    item_id = add(client, "base1-4").json()["id"]
    r = client.patch(
        f"/portfolio/items/{item_id}",
        json={"quantity": 3, "condition": "graded", "grade_company": "PSA", "grade": "9"},
        headers=ALICE,
    )
    assert r.status_code == 200
    assert r.json()["quantity"] == 3
    assert r.json()["total_value"] == 3000.0
    assert r.json()["grade"] == "9"
    notes = client.get("/portfolio", headers=ALICE).json()["notes"]
    assert any("PSA 9/10" in n for n in notes)

    assert client.get(f"/portfolio/items/{item_id}", headers=ALICE).json()["quantity"] == 3
    assert client.delete(f"/portfolio/items/{item_id}", headers=ALICE).status_code == 204
    assert client.get(f"/portfolio/items/{item_id}", headers=ALICE).status_code == 404
    assert client.delete(f"/portfolio/items/{item_id}", headers=ALICE).status_code == 404


def test_patch_can_clear_field(client: TestClient, fake_prices: FakePrices) -> None:
    item_id = add(client, "base1-4", purchase_price=100).json()["id"]
    r = client.patch(f"/portfolio/items/{item_id}", json={"purchase_price": None}, headers=ALICE)
    assert r.json()["purchase_price"] is None
    assert r.json()["pnl"] is None


def test_variant_selects_price(client: TestClient, fake_prices: FakePrices) -> None:
    assert add(client, "sv1-1", variant="reverseHolofoil").json()["unit_value"] == 0.5
    assert add(client, "sv1-1").json()["unit_value"] == 0.1


def test_eur_only_card_is_unpriced(client: TestClient, fake_prices: FakePrices) -> None:
    add(client, "eur-only")
    p = client.get("/portfolio", headers=ALICE).json()
    assert p["items"][0]["total_value"] is None
    assert p["unpriced_items"] == 1
    assert p["total_value"] == 0
    assert any("без ціни" in n for n in p["notes"])


def test_price_source_down_does_not_break_list(client: TestClient, fake_prices: FakePrices) -> None:
    add(client, "base1-4")
    fake_prices.broken.add("base1-4")
    r = client.get("/portfolio", headers=ALICE)
    assert r.status_code == 200
    assert r.json()["items"][0]["unit_value"] is None
    assert r.json()["unpriced_items"] == 1


def test_add_when_price_source_down_is_502(client: TestClient, fake_prices: FakePrices) -> None:
    fake_prices.broken.add("base1-4")
    assert add(client, "base1-4").status_code == 502


def test_purchase_price_rounded_to_cents(client: TestClient, fake_prices: FakePrices) -> None:
    item = add(client, "base1-4", purchase_price=12.345).json()
    assert item["purchase_price"] == 12.35
    r = client.patch(f"/portfolio/items/{item['id']}", json={"purchase_price": 1.005}, headers=ALICE)
    assert r.json()["purchase_price"] in (1.0, 1.01)  # двійкове округлення float — обидва коректні

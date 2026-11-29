import pytest
from fastapi.testclient import TestClient

from app import db
from app.main import app
from app.schemas import PricePoint, PriceResponse
from app.services import pricing
from app.services.portfolio import pick_price

client = TestClient(app)
ALICE = {"X-User-Id": "alice-device-0001"}
BOB = {"X-User-Id": "bob-device-0002"}

PRICES = {
    "base1-4": PriceResponse(
        card_id="base1-4",
        name="Charizard",
        set_name="Base Set",
        image="https://assets.tcgdex.net/en/base/base1/4/high.webp",
        raw=[
            PricePoint(source="TCGplayer (via TCGdex)", currency="USD", market=1000.0, variant="holofoil"),
            PricePoint(source="Cardmarket (via TCGdex)", currency="EUR", market=400.0, variant="normal"),
        ],
    ),
    "sv1-1": PriceResponse(
        card_id="sv1-1",
        name="Pineco",
        set_name="Scarlet & Violet",
        raw=[
            PricePoint(source="TCGplayer (via TCGdex)", currency="USD", market=0.1, variant="normal"),
            PricePoint(source="TCGplayer (via TCGdex)", currency="USD", market=0.5, variant="reverseHolofoil"),
        ],
    ),
    "eur-only": PriceResponse(
        card_id="eur-only",
        name="Euro Card",
        raw=[PricePoint(source="Cardmarket (via TCGdex)", currency="EUR", market=5.0)],
    ),
}


@pytest.fixture(autouse=True)
def fake_prices(monkeypatch):
    async def get_price(card_id: str):
        if card_id not in PRICES:
            raise pricing.CardNotFound(card_id)
        return PRICES[card_id]

    monkeypatch.setattr(pricing, "get_price", get_price)
    with db.connect() as conn:
        conn.execute("DELETE FROM portfolio_items")


def add(card_id, headers=ALICE, **kw):
    return client.post("/portfolio/items", json={"card_id": card_id, **kw}, headers=headers)


def test_requires_user_header():
    assert client.get("/portfolio").status_code == 422


def test_add_and_value_portfolio():
    r = add("base1-4", quantity=2, purchase_price=800)
    assert r.status_code == 201
    item = r.json()
    assert item["name"] == "Charizard" and item["set_name"] == "Base Set"
    assert item["unit_value"] == 1000.0 and item["total_value"] == 2000.0
    assert item["pnl"] == 400.0  # 2000 − 800 × 2

    add("sv1-1")  # без ціни купівлі
    p = client.get("/portfolio", headers=ALICE).json()
    assert p["total_value"] == 2000.1
    assert p["total_cost"] == 1600.0
    assert p["pnl"] == 400.0
    assert p["cards_count"] == 3
    assert p["unpriced_items"] == 0


def test_unknown_card_404():
    assert add("nope-1").status_code == 404


def test_users_are_isolated():
    item_id = add("base1-4").json()["id"]
    assert client.get("/portfolio", headers=BOB).json()["items"] == []
    assert client.delete(f"/portfolio/items/{item_id}", headers=BOB).status_code == 404
    assert client.patch(f"/portfolio/items/{item_id}", json={"quantity": 5}, headers=BOB).status_code == 404


def test_update_and_delete():
    item_id = add("base1-4").json()["id"]
    r = client.patch(
        f"/portfolio/items/{item_id}",
        json={"quantity": 3, "condition": "graded", "grade_company": "PSA", "grade": "9"},
        headers=ALICE,
    )
    assert r.status_code == 200
    assert r.json()["quantity"] == 3 and r.json()["total_value"] == 3000.0
    p = client.get("/portfolio", headers=ALICE).json()
    assert any("PSA 9/10" in n for n in p["notes"])

    assert client.delete(f"/portfolio/items/{item_id}", headers=ALICE).status_code == 204
    assert client.get(f"/portfolio/items/{item_id}", headers=ALICE).status_code == 404


def test_eur_only_card_is_unpriced():
    add("eur-only")
    p = client.get("/portfolio", headers=ALICE).json()
    assert p["items"][0]["total_value"] is None
    assert p["unpriced_items"] == 1 and p["total_value"] == 0


def test_pick_price_variant():
    assert pick_price(PRICES["sv1-1"], "reverseHolofoil").market == 0.5
    assert pick_price(PRICES["sv1-1"], None).market == 0.1  # normal раніше за reverseHolofoil
    assert pick_price(PRICES["base1-4"], None).currency == "USD"

"""Каталог за категоріями (ADR-0014): /sets, /sets/{id}/cards, /price, /portfolio з category, /images/sports."""

from typing import Any

from fastapi.testclient import TestClient

from tests.fakes import JPEG, FakePrices, FakeSetCatalog

ALICE = {"X-User-Id": "alice-device-0001"}
Fakes = dict[str, FakeSetCatalog]


# ---------- Сети ----------
def test_sets_default_category_is_pokemon(client: TestClient, fake_catalogs: Fakes) -> None:
    body = client.get("/sets").json()
    assert body["category"] == "pokemon"
    assert body["source"] == "TCGdex"
    assert body["sets"][0]["id"] == "base1"


def test_sets_by_category(client: TestClient, fake_catalogs: Fakes) -> None:
    body = client.get("/sets", params={"category": "sports"}).json()
    assert body["source"] == "CardSight AI"
    assert body["sets"] == [
        {
            "id": "prizm-dp-2023",
            "name": "Panini Prizm Draft Picks",
            "category": "sports",
            "series": "Basketball",
            "release_date": None,
            "year": None,
            "card_count": None,
            "logo": None,
            "code": "PRIZM DRAFT",
        }
    ]


def test_unknown_category_is_422(client: TestClient, fake_catalogs: Fakes) -> None:
    assert client.get("/sets", params={"category": "digimon"}).status_code == 422


def test_category_without_key_is_503_with_code(client: TestClient, fake_catalogs: Fakes) -> None:
    r = client.get("/sets", params={"category": "magic"})
    assert r.status_code == 503
    assert r.json()["code"] == "source_not_configured"
    assert "Magic" in r.json()["detail"]


def test_source_down_is_502_not_500(client: TestClient, fake_catalogs: Fakes) -> None:
    fake_catalogs["onepiece"].broken = True
    r = client.get("/sets", params={"category": "onepiece"})
    assert r.status_code == 502
    assert r.json()["code"] == "upstream_error"


# ---------- Картки сету ----------
def test_set_cards_paging(client: TestClient, fake_catalogs: Fakes) -> None:
    first = client.get("/sets/op01/cards", params={"category": "onepiece"}).json()
    assert [c["id"] for c in first["cards"]] == ["op-1", "op-2"]
    assert (first["offset"], first["next_offset"], first["source"]) == (0, 2, "JustTCG")
    last = client.get("/sets/op01/cards", params={"category": "onepiece", "offset": 2}).json()
    assert [c["id"] for c in last["cards"]] == ["op-3"]
    assert last["next_offset"] is None


def test_set_cards_not_found(client: TestClient, fake_catalogs: Fakes) -> None:
    assert client.get("/sets/nope/cards", params={"category": "onepiece"}).status_code == 404


def test_set_id_validated(client: TestClient, fake_catalogs: Fakes) -> None:
    assert client.get("/sets/..%2Fadmin/cards").status_code in (404, 422)
    assert client.get("/sets/op01/cards", params={"offset": -1}).status_code == 422


# ---------- Ціна ----------
def test_price_other_category(client: TestClient, fake_catalogs: Fakes) -> None:
    body = client.get("/price/op-shanks", params={"category": "onepiece"}).json()
    assert body["category"] == "onepiece"
    assert body["raw"][0]["source"] == "JustTCG"
    assert body["graded"] is None


def test_price_sports_with_graded(client: TestClient, fake_catalogs: Fakes) -> None:
    body = client.get("/price/wemby-2", params={"category": "sports"}).json()
    assert body["graded"] == {"PSA 9": 60.0, "PSA 10": 106.63}
    assert body["graded_source"] == "CardSight AI"


def test_price_pokemon_unchanged(client: TestClient, fake_prices: FakePrices, fake_catalogs: Fakes) -> None:
    body = client.get("/price/base1-4").json()
    assert body["category"] == "pokemon"
    assert body["raw"][0]["source"] == "TCGplayer (via TCGdex)"
    assert fake_catalogs["pokemon"].calls == []  # Pokémon — як і раніше, через TCGdex + PokemonPriceTracker


def test_price_category_without_key(client: TestClient) -> None:
    r = client.get("/price/x-1", params={"category": "lorcana"})
    assert (r.status_code, r.json()["code"]) == (503, "source_not_configured")


# ---------- Порада «грейдити чи ні» ----------
ADVICE = {"p10": 0.3, "p9": 0.5, "grading_fee": 25}


def test_grade_advice_sports(client: TestClient, fake_catalogs: Fakes) -> None:
    r = client.post("/grade-advice", json={**ADVICE, "card_id": "wemby-2", "category": "sports"})
    assert r.status_code == 200, r.text
    assert r.json()["price_sources"] == {
        "raw_price": "CardSight AI (eBay)",
        "psa9_price": "CardSight AI",
        "psa10_price": "CardSight AI",
    }


def test_grade_advice_game_without_graded_is_422(client: TestClient, fake_catalogs: Fakes) -> None:
    r = client.post("/grade-advice", json={**ADVICE, "card_id": "op-shanks", "category": "onepiece"})
    assert r.status_code == 422
    assert r.json()["code"] == "prices_unavailable"


# ---------- Портфель ----------
def add(client: TestClient, card_id: str, **kw: Any) -> Any:
    r = client.post("/portfolio", json={"card_id": card_id, **kw}, headers=ALICE)
    assert r.status_code == 201, r.text
    return r.json()


def test_portfolio_categories(client: TestClient, fake_prices: FakePrices, fake_catalogs: Fakes) -> None:
    assert add(client, "base1-4")["category"] == "pokemon"
    sports = add(client, "wemby-2", category="sports")
    assert (sports["category"], sports["unit_value"], sports["image"]) == ("sports", 16.25, "/images/sports/wemby-2")
    add(client, "op-shanks", category="onepiece")

    everything = client.get("/portfolio", headers=ALICE).json()
    assert {i["category"] for i in everything["items"]} == {"pokemon", "sports", "onepiece"}
    assert everything["total_value"] == 1000.0 + 16.25 + 3998.74

    only_sports = client.get("/portfolio", params={"category": "sports"}, headers=ALICE).json()
    assert [i["card_id"] for i in only_sports["items"]] == ["wemby-2"]
    assert only_sports["total_value"] == 16.25
    assert "price:wemby-2" in fake_catalogs["sports"].calls


def test_portfolio_unknown_card_in_category(client: TestClient, fake_catalogs: Fakes) -> None:
    r = client.post("/portfolio", json={"card_id": "base1-4", "category": "sports"}, headers=ALICE)
    assert r.status_code == 404


def test_portfolio_category_validated(client: TestClient, fake_catalogs: Fakes) -> None:
    r = client.post("/portfolio", json={"card_id": "x-1", "category": "digimon"}, headers=ALICE)
    assert r.status_code == 422
    assert client.get("/portfolio", params={"category": "digimon"}, headers=ALICE).status_code == 422


def test_portfolio_source_down_keeps_list(client: TestClient, fake_catalogs: Fakes) -> None:
    add(client, "wemby-2", category="sports")
    fake_catalogs["sports"].broken = True
    body = client.get("/portfolio", headers=ALICE).json()
    assert body["items"][0]["unit_value"] is None
    assert body["unpriced_items"] == 1


# ---------- Зображення спортивних карток ----------
def test_sports_image(client: TestClient, fake_catalogs: Fakes) -> None:
    r = client.get("/images/sports/wemby-2")
    assert r.status_code == 200
    assert r.content == JPEG
    assert r.headers["content-type"] == "image/jpeg"
    assert "max-age=86400" in r.headers["cache-control"]
    # Веб-застосунок — інший сайт: без cross-origin браузер не покаже фото (з same-site воно порожнє).
    assert r.headers["cross-origin-resource-policy"] == "cross-origin"
    assert client.get("/health/live").headers["cross-origin-resource-policy"] == "same-site"  # решта — як була


def test_sports_image_missing_or_not_an_image(client: TestClient, fake_catalogs: Fakes) -> None:
    assert client.get("/images/sports/nope").status_code == 404
    assert client.get("/images/sports/not-an-image").status_code == 404


def test_sports_image_without_key(client: TestClient) -> None:
    r = client.get("/images/sports/wemby-2")
    assert (r.status_code, r.json()["code"]) == (503, "source_not_configured")

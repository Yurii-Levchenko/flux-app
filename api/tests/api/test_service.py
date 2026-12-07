import pytest
from fastapi.testclient import TestClient

from app.domain import grading
from tests.fakes import FakeGradedPrices, FakePrices

GRADE_REQ = {"raw_price": 100, "psa9_price": 200, "psa10_price": 600, "p10": 0.3, "p9": 0.5, "grading_fee": 25}


def test_health(client: TestClient) -> None:
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert (body["status"], body["mock_mode"], body["database"]) == ("ok", True, "ok")
    assert body["version"]


def test_request_id_generated_and_echoed(client: TestClient) -> None:
    assert len(client.get("/health").headers["X-Request-ID"]) == 12
    assert client.get("/health", headers={"X-Request-ID": "abc123"}).headers["X-Request-ID"] == "abc123"


def test_request_id_is_truncated(client: TestClient) -> None:
    assert len(client.get("/health", headers={"X-Request-ID": "x" * 500}).headers["X-Request-ID"]) == 64


def test_grade_advice_endpoint(client: TestClient) -> None:
    r = client.post("/grade-advice", json=GRADE_REQ)
    assert r.status_code == 200
    assert r.json()["recommendation"] == "grade"


def test_grade_advice_domain_error_is_422(client: TestClient) -> None:
    r = client.post("/grade-advice", json={**GRADE_REQ, "p10": 0.7, "p9": 0.5})
    assert r.status_code == 422
    assert r.json()["detail"] == "p10 + p9 не може перевищувати 1"


def test_grade_advice_validation_error(client: TestClient) -> None:
    assert client.post("/grade-advice", json={**GRADE_REQ, "raw_price": -1}).status_code == 422


def test_grade_advice_manual_prices_echoed(client: TestClient) -> None:
    body = client.post("/grade-advice", json=GRADE_REQ).json()
    assert (body["raw_price"], body["psa9_price"], body["psa10_price"]) == (100, 200, 600)
    assert body["price_sources"] == {"raw_price": "user", "psa9_price": "user", "psa10_price": "user"}
    assert body["notes"] == []


AUTO_REQ = {"card_id": "base1-4", "p10": 0.3, "p9": 0.5, "grading_fee": 25}


def test_grade_advice_auto_prices(client: TestClient, fake_prices: FakePrices, fake_graded: FakeGradedPrices) -> None:
    r = client.post("/grade-advice", json=AUTO_REQ)
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["raw_price"], body["psa9_price"], body["psa10_price"]) == (1000.0, 2560.0, 7273.13)
    assert body["price_sources"] == {
        "raw_price": "TCGplayer (via TCGdex)",
        "psa9_price": "PokemonPriceTracker",
        "psa10_price": "PokemonPriceTracker",
    }
    assert body["expected_value_graded"] == round(0.3 * 7273.13 + 0.5 * 2560 + 0.2 * 1000, 2)
    assert any("eBay" in n for n in body["notes"])


def test_grade_advice_auto_fee_by_condition(
    client: TestClient, fake_prices: FakePrices, fake_graded: FakeGradedPrices
) -> None:
    r = client.post("/grade-advice", json={"card_id": "base1-4", "condition": "mint"})
    assert r.status_code == 200, r.text
    body = r.json()
    # PSA 10 = $7,273.13 → тариф Premier ($599, до $10,000) + $30 доставка
    assert (body["service_level"], body["grading_fee"], body["shipping_and_other"]) == ("Premier", 599, 30)
    assert (body["p10"], body["p9"], body["condition"]) == (0.5, 0.4, "mint")
    assert body["expected_value_graded"] == round(0.5 * 7273.13 + 0.4 * 2560 + 0.1 * 1000, 2)
    assert any("eBay" in n for n in body["notes"])


def test_grade_advice_manual_price_has_priority(
    client: TestClient, fake_prices: FakePrices, fake_graded: FakeGradedPrices
) -> None:
    body = client.post("/grade-advice", json={**AUTO_REQ, "psa10_price": 9000}).json()
    assert body["psa10_price"] == 9000
    assert body["psa9_price"] == 2560.0
    assert body["price_sources"]["psa10_price"] == "user"
    assert body["price_sources"]["psa9_price"] == "PokemonPriceTracker"


def test_grade_advice_only_raw_missing(
    client: TestClient, fake_prices: FakePrices, fake_graded: FakeGradedPrices
) -> None:
    body = client.post("/grade-advice", json={**AUTO_REQ, "psa9_price": 200, "psa10_price": 600}).json()
    assert body["raw_price"] == 1000.0
    assert body["notes"] == []  # примітки про PSA — лише коли ціни PSA взято з джерела


def test_grade_advice_needs_card_id_or_prices(client: TestClient) -> None:
    r = client.post("/grade-advice", json={"p10": 0.3, "p9": 0.5, "grading_fee": 25})
    assert r.status_code == 422
    assert r.json()["code"] == "prices_unavailable"


def test_grade_advice_no_graded_source(client: TestClient, fake_prices: FakePrices) -> None:
    r = client.post("/grade-advice", json=AUTO_REQ)
    assert r.status_code == 422
    assert r.json()["code"] == "prices_unavailable"
    assert "PSA 9, PSA 10" in r.json()["detail"]
    assert "psa9_price, psa10_price" in r.json()["detail"]


def test_grade_advice_source_down_uses_manual(
    client: TestClient, fake_prices: FakePrices, fake_graded: FakeGradedPrices
) -> None:
    fake_graded.broken = True
    assert client.post("/grade-advice", json=AUTO_REQ).status_code == 422
    r = client.post("/grade-advice", json={**AUTO_REQ, "psa9_price": 200, "psa10_price": 600})
    assert r.status_code == 200
    assert r.json()["raw_price"] == 1000.0


def test_grade_advice_no_usd_raw(client: TestClient, fake_prices: FakePrices, fake_graded: FakeGradedPrices) -> None:
    r = client.post("/grade-advice", json={**AUTO_REQ, "card_id": "eur-only", "psa9_price": 1, "psa10_price": 2})
    assert r.status_code == 422
    assert "raw" in r.json()["detail"]


def test_grade_advice_unknown_card(client: TestClient, fake_prices: FakePrices) -> None:
    assert client.post("/grade-advice", json={**AUTO_REQ, "card_id": "nope"}).status_code == 404


def test_grade_advice_invalid_probabilities_skip_sources(
    client: TestClient, fake_prices: FakePrices, fake_graded: FakeGradedPrices
) -> None:
    assert client.post("/grade-advice", json={**AUTO_REQ, "p10": 0.7, "p9": 0.5}).status_code == 422
    assert fake_prices.calls == []
    assert fake_graded.calls == []


def test_unhandled_error_returns_500_with_request_id(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    def boom(_: object) -> None:
        raise RuntimeError("boom")

    monkeypatch.setattr(grading, "advise", boom)
    # Той самий клієнт (один event loop), лише без проброшування помилки в тест.
    monkeypatch.setattr(client._transport, "raise_server_exceptions", False)
    r = client.post("/grade-advice", json=GRADE_REQ, headers={"X-Request-ID": "req-500"})
    assert r.status_code == 500
    assert r.json() == {"detail": "Внутрішня помилка сервера", "code": "internal_error", "request_id": "req-500"}
    assert r.headers["X-Request-ID"] == "req-500"


def test_openapi_lists_all_endpoints(client: TestClient) -> None:
    paths = set(client.get("/openapi.json").json()["paths"])
    assert {
        "/health/live",
        "/health/ready",
        "/scan",
        "/price/{card_id}",
        "/grade-advice",
        "/portfolio",
        "/portfolio/{item_id}",
    } <= paths

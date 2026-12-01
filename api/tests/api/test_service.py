import pytest
from fastapi.testclient import TestClient

from app.domain import grading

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

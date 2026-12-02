"""Портфель без реєстрації: POST /portfolio, GET /portfolio, DELETE /portfolio/{item_id} з X-Device-Id.

Перевіряємо у режимі, як на сервері (AUTH_MODE=supabase): device_id працює без токена.
"""

from collections.abc import Iterator
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api import deps
from app.container import build_container
from app.core.config import Settings
from app.main import create_app
from tests.auth_helpers import SUPABASE_URL, FakeSupabase, bearer
from tests.fakes import FakePrices

PHONE_A = {"X-Device-Id": "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b"}
PHONE_B = {"X-Device-Id": "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b"}


@pytest.fixture
def supa() -> FakeSupabase:
    return FakeSupabase()


def make_client(supa: FakeSupabase, **overrides: Any) -> Iterator[TestClient]:
    cfg = Settings(auth_mode="supabase", supabase_url=SUPABASE_URL, mock_mode=True, **overrides)
    app = create_app(cfg, container_factory=lambda s: build_container(s, transport=supa.handler()))
    prices = FakePrices()
    app.dependency_overrides[deps.get_prices] = lambda: prices
    with TestClient(app) as client:
        yield client


@pytest.fixture
def api(supa: FakeSupabase) -> Iterator[TestClient]:
    yield from make_client(supa)


def add(api: TestClient, card_id: str, headers: dict[str, str] = PHONE_A, **kw: Any) -> httpx.Response:
    return api.post("/portfolio", json={"card_id": card_id, **kw}, headers=headers)


def test_demo_flow_add_value_delete(api: TestClient) -> None:
    """Сценарій демо: додати картки → загальна вартість → видалити."""
    raw = add(api, "base1-4", quantity=2)
    assert raw.status_code == 201, raw.text
    graded = add(api, "sv1-1", condition="graded", grade_company="PSA", grade="10")
    assert graded.status_code == 201, graded.text
    assert graded.json()["grade"] == "10"

    p = api.get("/portfolio", headers=PHONE_A).json()
    assert p["cards_count"] == 3
    assert p["total_value"] == 2000.1  # 1000 × 2 + 0.10
    assert {i["id"] for i in p["items"]} == {raw.json()["id"], graded.json()["id"]}

    r = api.delete(f"/portfolio/{raw.json()['id']}", headers=PHONE_A)
    assert r.status_code == 204
    p = api.get("/portfolio", headers=PHONE_A).json()
    assert p["cards_count"] == 1
    assert p["total_value"] == 0.1


def test_portfolio_survives_between_requests_by_device_id(api: TestClient) -> None:
    add(api, "base1-4")
    # Той самий device_id, інший регістр — той самий користувач.
    upper = {"X-Device-Id": PHONE_A["X-Device-Id"].upper()}
    assert len(api.get("/portfolio", headers=upper).json()["items"]) == 1


def test_devices_are_isolated(api: TestClient) -> None:
    item_id = add(api, "base1-4").json()["id"]
    assert api.get("/portfolio", headers=PHONE_B).json()["items"] == []
    assert api.delete(f"/portfolio/{item_id}", headers=PHONE_B).status_code == 404
    assert api.get("/portfolio", headers=PHONE_A).json()["cards_count"] == 1


def test_delete_missing_item_404(api: TestClient) -> None:
    assert api.delete("/portfolio/999999", headers=PHONE_A).status_code == 404


def test_without_device_id_401(api: TestClient) -> None:
    assert api.get("/portfolio").status_code == 401
    assert api.post("/portfolio", json={"card_id": "base1-4"}).status_code == 401


@pytest.mark.parametrize("bad", ["", "abc", "not-a-uuid-at-all-0000", "1' OR '1'='1"])
def test_invalid_device_id_401(api: TestClient, bad: str) -> None:
    assert api.get("/portfolio", headers={"X-Device-Id": bad}).status_code == 401


def test_device_id_cannot_reach_supabase_user(api: TestClient, supa: FakeSupabase) -> None:
    """device_id, що збігається з UUID користувача Supabase, — інший користувач (префікс device-)."""
    user_uuid = "6f1c2a9e-1111-4c2b-9d3e-000000000001"
    r = api.post("/portfolio", json={"card_id": "base1-4"}, headers=bearer(supa.token(sub=user_uuid)))
    assert r.status_code == 201
    assert api.get("/portfolio", headers={"X-Device-Id": user_uuid}).json()["items"] == []


def test_token_has_priority_over_device_id(api: TestClient, supa: FakeSupabase) -> None:
    add(api, "base1-4")
    headers = {**PHONE_A, **bearer(supa.token())}
    assert api.get("/portfolio", headers=headers).json()["items"] == []


def test_me_shows_device_user(api: TestClient) -> None:
    me = api.get("/me", headers=PHONE_A).json()
    assert me["is_anonymous"] is True
    assert me["auth_provider"] == "device"


def test_device_auth_can_be_disabled(supa: FakeSupabase) -> None:
    for client in make_client(supa, device_auth_enabled=False):
        assert client.get("/portfolio", headers=PHONE_A).status_code == 401


def test_validation(api: TestClient) -> None:
    assert add(api, "base1-4", quantity=0).status_code == 422
    assert add(api, "base1-4", condition="mint").status_code == 422
    assert add(api, "nope-1").status_code == 404


def test_endpoints_in_openapi(api: TestClient) -> None:
    paths = api.get("/openapi.json").json()["paths"]
    assert {"get", "post"} <= set(paths["/portfolio"])
    assert "delete" in paths["/portfolio/{item_id}"]
    params = {p["name"] for p in paths["/portfolio"]["get"]["parameters"]}
    assert "X-Device-Id" in params


def test_claim_device_moves_collection_to_account(api: TestClient, supa: FakeSupabase) -> None:
    """Зібрав колекцію без реєстрації → увійшов в акаунт → картки тепер в акаунті."""
    add(api, "base1-4")
    add(api, "sv1-1")
    account = bearer(supa.token())

    r = api.post("/me/claim-device", headers={**account, **PHONE_A})
    assert r.status_code == 200, r.text
    assert r.json() == {"moved_items": 2, "moved_marks": 0, "moved_sets": 0}
    assert api.get("/portfolio", headers=account).json()["cards_count"] == 2
    assert api.get("/portfolio", headers=PHONE_A).json()["items"] == []
    # Повторний виклик нічого не ламає.
    assert api.post("/me/claim-device", headers={**account, **PHONE_A}).json() == {
        "moved_items": 0,
        "moved_marks": 0,
        "moved_sets": 0,
    }


def test_claim_device_needs_account_and_device(api: TestClient, supa: FakeSupabase) -> None:
    assert api.post("/me/claim-device", headers=PHONE_A).status_code == 400  # без акаунта
    assert api.post("/me/claim-device", headers=bearer(supa.token())).status_code == 400  # без device_id
    bad = {"X-Device-Id": "not-a-uuid"}
    assert api.post("/me/claim-device", headers={**bearer(supa.token()), **bad}).status_code == 400

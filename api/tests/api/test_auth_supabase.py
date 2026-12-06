"""Повний шлях запиту з токеном Supabase: автентифікація, ізоляція даних між користувачами (IDOR), акаунт."""

from collections.abc import Iterator
from contextlib import contextmanager

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api import deps
from app.container import build_container
from app.core.config import Settings
from app.core.errors import UpstreamError
from app.integrations.supabase_admin import SupabaseAuthAdmin
from app.main import create_app
from tests.auth_helpers import SUPABASE_URL, FakeSupabase, bearer
from tests.fakes import FakePrices

ALICE_ID = "11111111-aaaa-4aaa-8aaa-000000000001"
BOB_ID = "22222222-bbbb-4bbb-8bbb-000000000002"


@pytest.fixture
def supa() -> FakeSupabase:
    return FakeSupabase()


@pytest.fixture
def api(supa: FakeSupabase) -> Iterator[TestClient]:
    cfg = Settings(auth_mode="supabase", supabase_url=SUPABASE_URL, mock_mode=True, rate_limit_write_per_minute=3)
    app = create_app(cfg, container_factory=lambda s: build_container(s, transport=supa.handler()))
    prices = FakePrices()
    app.dependency_overrides[deps.get_prices] = lambda: prices
    with TestClient(app) as client:
        yield client


def add(api: TestClient, token: str, card_id: str = "base1-4") -> int:
    r = api.post("/portfolio", json={"card_id": card_id}, headers=bearer(token))
    assert r.status_code == 201, r.text
    item_id: int = r.json()["id"]
    return item_id


def test_no_token_is_401(api: TestClient) -> None:
    r = api.get("/portfolio")
    assert r.status_code == 401
    assert r.json()["detail"] == "Потрібна автентифікація"
    assert r.json()["code"] == "unauthorized"
    assert r.json()["request_id"] == r.headers["X-Request-ID"]
    assert r.headers["WWW-Authenticate"] == "Bearer"


def test_x_user_id_is_ignored_in_supabase_mode(api: TestClient) -> None:
    """Підробити користувача заголовком неможливо: у продакшн-режимі X-User-Id не має сили."""
    assert api.get("/portfolio", headers={"X-User-Id": ALICE_ID}).status_code == 401


def test_invalid_token_is_401_without_details(api: TestClient, supa: FakeSupabase) -> None:
    r = api.get("/portfolio", headers=bearer(supa.token(role="anon")))
    assert r.status_code == 401
    assert r.json()["detail"] == "Потрібна автентифікація"  # причину бачить лише лог


def test_users_cannot_access_each_other(api: TestClient, supa: FakeSupabase) -> None:
    alice, bob = supa.token(sub=ALICE_ID), supa.token(sub=BOB_ID)
    item_id = add(api, alice)

    assert api.get("/portfolio", headers=bearer(bob)).json()["items"] == []
    assert api.delete(f"/portfolio/{item_id}", headers=bearer(bob)).status_code == 404
    assert api.get("/portfolio", headers=bearer(alice)).json()["cards_count"] == 1


def test_me_reflects_sign_in_type(api: TestClient, supa: FakeSupabase) -> None:
    anon = supa.token(sub=ALICE_ID, is_anonymous=True, app_metadata={})
    me = api.get("/me", headers=bearer(anon)).json()
    assert (me["user_id"], me["is_anonymous"], me["auth_provider"]) == (ALICE_ID, True, "anonymous")

    # Користувач прив'язав Google до анонімного акаунта — той самий sub, дані зберігаються.
    linked = supa.token(sub=ALICE_ID, app_metadata={"provider": "google"})
    me = api.get("/me", headers=bearer(linked)).json()
    assert (me["is_anonymous"], me["auth_provider"]) == (False, "google")


def test_export_and_delete_account(api: TestClient, supa: FakeSupabase) -> None:
    alice = supa.token(sub=ALICE_ID)
    add(api, alice)
    note = {"card_id": "base1-4", "raw_condition": "NM", "acquired_on": "2026-12-01", "note": "Від друга"}
    assert api.post("/portfolio", json=note, headers=bearer(alice)).status_code == 201
    api.post("/scan", files={"image": ("c.jpg", b"\xff\xd8\xff\xe0" + bytes(32), "image/jpeg")}, headers=bearer(alice))

    export = api.get("/me/export", headers=bearer(alice)).json()
    assert export["profile"]["user_id"] == ALICE_ID
    assert [i["card_id"] for i in export["portfolio"]] == ["base1-4", "base1-4"]
    assert {(i["raw_condition"], i["acquired_on"], i["note"]) for i in export["portfolio"]} == {
        (None, None, None),
        ("NM", "2026-12-01", "Від друга"),
    }
    assert export["scans"][0]["name"] == "Charizard"

    assert api.delete("/me", headers=bearer(alice)).status_code == 204
    fresh = api.get("/me/export", headers=bearer(alice)).json()  # новий вхід = порожній профіль
    assert fresh["portfolio"] == []
    assert fresh["scans"] == []


def test_write_rate_limit(api: TestClient, supa: FakeSupabase) -> None:
    alice = supa.token(sub=ALICE_ID)
    for _ in range(3):
        add(api, alice)
    r = api.post("/portfolio", json={"card_id": "base1-4"}, headers=bearer(alice))
    assert r.status_code == 429
    assert int(r.headers["Retry-After"]) >= 1
    # Ліміт — на користувача: інший не постраждав.
    add(api, supa.token(sub=BOB_ID))


def test_jwks_outage_is_503_not_open_access(supa: FakeSupabase, api: TestClient) -> None:
    supa.jwks_down = True
    assert api.get("/portfolio", headers=bearer(supa.token())).status_code == 503


def test_missing_verifier_fails_closed(api: TestClient, supa: FakeSupabase) -> None:
    api.app.state.container.token_verifier = None  # type: ignore[attr-defined]
    assert api.get("/portfolio", headers=bearer(supa.token())).status_code == 503


# ---------- Видалення входу в Supabase Auth (Admin API) ----------
ADMIN_KEY = "sb_secret_test_not_real"


@pytest.fixture
def admin_calls() -> list[httpx.Request]:
    return []


@contextmanager
def admin_api(supa: FakeSupabase, calls: list[httpx.Request], status: int = 200) -> Iterator[TestClient]:
    def fallback(request: httpx.Request) -> httpx.Response:
        if request.url.path.startswith("/auth/v1/admin/users/"):
            calls.append(request)
            return httpx.Response(status, json={})
        return httpx.Response(404)

    cfg = Settings(
        auth_mode="supabase",
        supabase_url=SUPABASE_URL,
        supabase_service_role_key=ADMIN_KEY,
        mock_mode=True,
    )
    app = create_app(cfg, container_factory=lambda s: build_container(s, transport=supa.handler(fallback)))
    prices = FakePrices()
    app.dependency_overrides[deps.get_prices] = lambda: prices
    with TestClient(app) as client:
        yield client


def test_delete_account_removes_supabase_login(supa: FakeSupabase, admin_calls: list[httpx.Request]) -> None:
    with admin_api(supa, admin_calls) as api:
        alice = supa.token(sub=ALICE_ID)
        assert api.delete("/me", headers=bearer(alice)).status_code == 204

    [call] = admin_calls
    assert call.method == "DELETE"
    assert str(call.url) == f"{SUPABASE_URL}/auth/v1/admin/users/{ALICE_ID}"
    assert call.headers["apikey"] == ADMIN_KEY
    assert call.headers["Authorization"] == f"Bearer {ADMIN_KEY}"


def test_already_deleted_login_is_fine(supa: FakeSupabase, admin_calls: list[httpx.Request]) -> None:
    with admin_api(supa, admin_calls, status=404) as api:
        assert api.delete("/me", headers=bearer(supa.token(sub=ALICE_ID))).status_code == 204


def test_admin_failure_keeps_data(supa: FakeSupabase, admin_calls: list[httpx.Request]) -> None:
    """Supabase не видалив вхід — наші дані теж лишаються, людина може повторити."""
    with admin_api(supa, admin_calls, status=500) as api:
        alice = supa.token(sub=ALICE_ID)
        add(api, alice)
        r = api.delete("/me", headers=bearer(alice))
        assert r.status_code == 502
        assert r.json()["code"] == "upstream_error"
        assert api.get("/portfolio", headers=bearer(alice)).json()["cards_count"] == 1


def test_device_user_is_not_sent_to_supabase(supa: FakeSupabase, admin_calls: list[httpx.Request]) -> None:
    with admin_api(supa, admin_calls) as api:
        device = {"X-Device-Id": "3f2c8a9e-1111-4c2b-9d3e-000000000009"}
        assert api.delete("/me", headers=device).status_code == 204
    assert admin_calls == []


@pytest.mark.anyio
async def test_admin_network_error_is_upstream_error() -> None:
    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down", request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(down)) as http:
        admin = SupabaseAuthAdmin(http, SUPABASE_URL, ADMIN_KEY)
        with pytest.raises(UpstreamError):
            await admin.delete_user(ALICE_ID)

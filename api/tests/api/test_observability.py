"""Спостережуваність і обробка помилок на рівні HTTP: health, метрики, формат помилок, події активності."""

import asyncio
from collections.abc import AsyncIterator, Callable

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker
from sqlalchemy.pool import NullPool

from app.api import deps
from app.container import build_container
from app.core.config import Settings
from app.db.models import ActivityEvent
from app.db.session import get_session, make_engine
from app.main import create_app
from app.schemas import PriceResponse
from tests.auth_helpers import SUPABASE_URL
from tests.fakes import FakePrices

USER = {"X-User-Id": "observed-device-01"}
JPEG = {"image": ("c.jpg", b"\xff\xd8\xff\xe0" + bytes(16), "image/jpeg")}
WithSettings = Callable[..., None]


def events() -> list[tuple[str, str | None]]:
    async def fetch() -> list[tuple[str, str | None]]:
        engine = make_engine(poolclass=NullPool)
        async with async_sessionmaker(engine)() as s:
            rows = (await s.scalars(select(ActivityEvent).order_by(ActivityEvent.id))).all()
        await engine.dispose()
        return [(r.name, r.user_id) for r in rows]

    return asyncio.run(fetch())


class TestHealth:
    def test_live_has_no_dependencies(self, client: TestClient) -> None:
        r = client.get("/health/live")
        assert r.status_code == 200
        assert r.json()["status"] == "ok"

    def test_ready_and_alias(self, client: TestClient) -> None:
        for path in ("/health/ready", "/health"):
            assert client.get(path).json()["database"] == "ok"

    def test_ready_fails_when_database_down(self, client: TestClient, app: FastAPI) -> None:
        class BrokenSession:
            async def execute(self, *_: object) -> None:
                raise OperationalError("SELECT 1", {}, Exception("connection refused"))

        async def broken() -> AsyncIterator[BrokenSession]:
            yield BrokenSession()

        app.dependency_overrides[get_session] = broken
        r = client.get("/health/ready")
        assert r.status_code == 503
        assert r.json() == {"status": "unavailable", "database": "error", "code": "database_unavailable"}
        assert client.get("/health/live").status_code == 200  # процес живий — перезапуск не потрібен


class TestErrorEnvelope:
    def test_unknown_route(self, client: TestClient) -> None:
        r = client.get("/no/such/path")
        assert r.status_code == 404
        assert r.json()["code"] == "not_found"
        assert r.json()["request_id"] == r.headers["X-Request-ID"]

    def test_method_not_allowed(self, client: TestClient) -> None:
        r = client.put("/health/live")
        assert r.status_code == 405
        assert r.json()["code"] == "method_not_allowed"

    def test_validation_error_does_not_echo_input(self, client: TestClient, fake_prices: FakePrices) -> None:
        r = client.post("/portfolio/items", json={"card_id": "base1-4", "quantity": "SECRET-VALUE"}, headers=USER)
        assert r.status_code == 422
        body = r.json()
        assert body["code"] == "validation_error"
        assert body["detail"][0]["loc"] == ["body", "quantity"]
        assert "SECRET-VALUE" not in r.text

    @pytest.mark.parametrize(
        ("exc", "status", "code"),
        [
            (OperationalError("SELECT", {}, Exception("timeout")), 503, "database_unavailable"),
            (IntegrityError("INSERT", {}, Exception("duplicate")), 409, "conflict"),
        ],
    )
    def test_database_errors(self, client: TestClient, app: FastAPI, exc: Exception, status: int, code: str) -> None:
        class Failing:
            async def get_price(self, card_id: str) -> PriceResponse:
                raise exc

        app.dependency_overrides[deps.get_prices] = Failing
        r = client.get("/price/base1-4")
        assert r.status_code == status
        assert r.json()["code"] == code
        assert "timeout" not in r.text
        assert "duplicate" not in r.text


class TestMetrics:
    def test_metrics_exposed_locally(self, client: TestClient, fake_prices: FakePrices) -> None:
        client.get("/price/base1-4")
        client.get("/price/nope")
        client.get("/random/garbage/path")
        text = client.get("/metrics").text
        assert 'flux_http_requests_total{method="GET",route="/price/{card_id}",status="200"}' in text
        assert 'route="__unmatched__"' in text  # довільні URL не множать ряди
        assert "/random/garbage/path" not in text
        assert 'flux_errors_total{code="not_found",status="404"}' in text

    def test_scan_and_activity_metrics(self, client: TestClient) -> None:
        client.post("/scan", files=JPEG, headers=USER)
        text = client.get("/metrics").text
        assert 'flux_scans_total{mock="true",result="success"}' in text
        assert 'flux_activity_events_total{event="scan_completed"}' in text

    def test_auth_failure_metric(self, client: TestClient) -> None:
        client.get("/portfolio", headers={"X-User-Id": "bad"})
        assert 'flux_auth_failures_total{reason="dev_user"}' in client.get("/metrics").text

    def test_metrics_token(self) -> None:
        cfg = Settings(auth_mode="dev", metrics_token="scrape-secret")
        with TestClient(create_app(cfg, container_factory=build_container)) as c:
            assert c.get("/metrics").status_code == 401
            assert c.get("/metrics", headers={"Authorization": "Bearer wrong"}).status_code == 401
            assert c.get("/metrics", headers={"Authorization": "Bearer scrape-secret"}).status_code == 200

    def test_metrics_hidden_in_production_without_token(self) -> None:
        cfg = Settings(
            environment="production",
            auth_mode="supabase",
            supabase_url=SUPABASE_URL,
            cors_origins="https://mintbinder.app",
            database_url="postgresql://u:p@h/db",
        )
        with TestClient(create_app(cfg, container_factory=build_container)) as c:
            assert c.get("/metrics").status_code == 404


class TestActivity:
    def test_funnel_events_recorded(self, client: TestClient, fake_prices: FakePrices) -> None:
        client.post("/scan", files=JPEG, headers=USER)
        item = client.post("/portfolio/items", json={"card_id": "base1-4"}, headers=USER).json()
        client.delete(f"/portfolio/items/{item['id']}", headers=USER)
        client.get("/me/export", headers=USER)
        uid = USER["X-User-Id"]
        assert events() == [
            ("user_signed_up", uid),  # лише один раз, хоча запитів було кілька
            ("scan_completed", uid),
            ("portfolio_item_added", uid),
            ("portfolio_item_removed", uid),
            ("data_exported", uid),
        ]

    def test_limit_and_deletion_events(self, client: TestClient, with_settings: WithSettings) -> None:
        with_settings(free_scans_per_month=1)
        from tests.fakes import FakeRecognizer

        fake = FakeRecognizer()
        client.app.dependency_overrides[deps.get_recognizer] = lambda: fake  # type: ignore[attr-defined]
        client.post("/scan", files=JPEG, headers=USER)
        assert client.post("/scan", files=JPEG, headers=USER).status_code == 429
        client.delete("/me", headers=USER)
        names = [name for name, _ in events()]
        assert "scan_limit_reached" in names
        assert ("account_deleted", None) in events()
        assert all(user is None for _, user in events())  # після видалення всі події знеособлені

"""Налаштування, контейнер залежностей, вартість скану, mock-режим, middleware."""

from datetime import UTC, datetime

import pytest

from app.container import build_container
from app.core.config import Settings
from app.core.errors import AppError, NotFoundError
from app.integrations.claude import ClaudeRecognizer
from app.integrations.mock import MOCK_CANDIDATES, MockRecognizer, StaticCatalog
from app.observability.middleware import RequestContextMiddleware
from app.repositories.scans import month_start
from app.schemas import CardReading
from app.services.scan import ScanCostCalculator
from app.services.scan_catalog import ScanCatalog


class TestSettings:
    @pytest.mark.parametrize(
        ("url", "expected"),
        [
            ("postgres://u:p@h:5432/d", "postgresql+asyncpg://u:p@h:5432/d"),
            ("postgresql://u:p@h/d", "postgresql+asyncpg://u:p@h/d"),
            ("postgresql+asyncpg://u:p@h/d", "postgresql+asyncpg://u:p@h/d"),
            ("sqlite+aiosqlite:///x.db", "sqlite+aiosqlite:///x.db"),
        ],
    )
    def test_database_url_gets_async_driver(self, url: str, expected: str) -> None:
        assert Settings(database_url=url).database_url == expected

    def test_scan_is_mock(self) -> None:
        assert Settings(anthropic_api_key=None, mock_mode=False).scan_is_mock
        assert Settings(anthropic_api_key="k", mock_mode=True).scan_is_mock
        assert not Settings(anthropic_api_key="k", mock_mode=False).scan_is_mock

    def test_cors_origins_parsed(self) -> None:
        assert Settings(cors_origins="https://a.app, https://b.app ,").cors_origin_list == [
            "https://a.app",
            "https://b.app",
        ]

    def test_is_sqlite(self) -> None:
        assert Settings(database_url="sqlite+aiosqlite:///x.db").is_sqlite
        assert not Settings(database_url="postgresql://h/d").is_sqlite


class TestContainer:
    @pytest.mark.anyio
    async def test_mock_wiring(self) -> None:
        c = build_container(Settings(mock_mode=True))
        assert isinstance(c.recognizer, MockRecognizer)
        assert isinstance(c.catalog, StaticCatalog)
        await c.aclose()
        assert c.http.is_closed

    @pytest.mark.anyio
    async def test_real_wiring(self) -> None:
        c = build_container(Settings(mock_mode=False, anthropic_api_key="test-key"))
        assert isinstance(c.recognizer, ClaudeRecognizer)
        assert isinstance(c.catalog, ScanCatalog)  # Pokémon — TCGdex, інші ігри й спорт — їхні каталоги
        assert c.cache_store is not None  # постійний кеш у БД увімкнено за замовчуванням
        await c.aclose()

    @pytest.mark.anyio
    async def test_db_cache_can_be_disabled(self) -> None:
        c = build_container(Settings(mock_mode=True, db_cache=False))
        assert c.cache_store is None
        await c.aclose()


class TestScanCost:
    def test_cost(self) -> None:
        assert ScanCostCalculator(5, 25).cost(1500, 200) == pytest.approx(0.0125)

    @pytest.mark.parametrize(("pin", "pout"), [(None, 25), (5, None), (None, None)])
    def test_no_prices(self, pin: float | None, pout: float | None) -> None:
        assert ScanCostCalculator(pin, pout).cost(1000, 100) is None


def test_month_start() -> None:
    assert month_start(datetime(2026, 11, 29, 18, 5, tzinfo=UTC)) == datetime(2026, 11, 1, tzinfo=UTC)
    assert month_start().day == 1


@pytest.mark.anyio
async def test_mock_recognizer_and_catalog() -> None:
    rec = await MockRecognizer().recognize(b"", "image/jpeg")
    assert rec.mock
    assert rec.reading.name == "Charizard"
    reading = CardReading(category="pokemon", name="x", confidence=1)
    candidates = await StaticCatalog().find_candidates(reading)
    assert [c.id for c in candidates] == [MOCK_CANDIDATES[0].id]
    candidates[0].set_name = "змінено"
    assert MOCK_CANDIDATES[0].set_name == "Base Set"  # повертаємо копії, а не спільний об'єкт


def test_errors_keep_default_status() -> None:
    assert NotFoundError("x").status_code == 404
    assert AppError("x", status_code=503).status_code == 503
    assert AppError("x").message == "x"


@pytest.mark.anyio
async def test_middleware_passes_non_http_scopes() -> None:
    seen: list[str] = []

    async def inner(scope, receive, send):  # type: ignore[no-untyped-def]
        seen.append(scope["type"])

    async def noop(*_):  # type: ignore[no-untyped-def]
        return None

    await RequestContextMiddleware(inner)({"type": "lifespan"}, noop, noop)
    assert seen == ["lifespan"]

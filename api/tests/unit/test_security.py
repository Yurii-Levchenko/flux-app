"""Конфігурація безпеки: захист продакшну, заголовки, документація, rate limit, перевірка фото, TLS до БД."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.container import build_container
from app.core.config import Settings
from app.core.rate_limit import SlidingWindowLimiter
from app.db import session as db_session
from app.main import create_app
from app.services.images import sniff_media_type
from tests.auth_helpers import SUPABASE_URL

PROD = {
    "environment": "production",
    "auth_mode": "supabase",
    "supabase_url": SUPABASE_URL,
    "cors_origins": "https://mintbinder.app",
    "database_url": "postgresql://u:p@db.example.com:5432/flux",
}


class TestProductionGuard:
    def test_valid_production_config(self) -> None:
        cfg = Settings(**PROD)
        assert cfg.is_production
        assert not cfg.show_docs
        assert cfg.use_database_ssl
        assert cfg.jwks_url == f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json"
        assert cfg.jwt_issuer == f"{SUPABASE_URL}/auth/v1"

    @pytest.mark.parametrize(
        ("override", "message"),
        [
            ({"auth_mode": "dev"}, "AUTH_MODE"),
            ({"cors_origins": "*"}, "CORS_ORIGINS"),
            ({"database_url": "sqlite+aiosqlite:///x.db"}, "DATABASE_URL"),
        ],
    )
    def test_unsafe_production_config_refuses_to_start(self, override: dict[str, str], message: str) -> None:
        with pytest.raises(ValidationError, match=message):
            Settings(**{**PROD, **override})

    def test_supabase_mode_requires_url(self) -> None:
        with pytest.raises(ValidationError, match="SUPABASE_URL"):
            Settings(auth_mode="supabase", supabase_url=None)

    def test_secrets_are_not_printed(self) -> None:
        cfg = Settings(auth_mode="dev", anthropic_api_key="sk-ant-secret", supabase_jwt_secret="jwt-secret")
        assert "sk-ant-secret" not in repr(cfg)
        assert "jwt-secret" not in str(cfg.model_dump())

    def test_overrides(self) -> None:
        cfg = Settings(**PROD, docs_enabled=True, database_ssl=False)
        assert cfg.show_docs
        assert not cfg.use_database_ssl
        assert not Settings(auth_mode="dev", database_url="sqlite+aiosqlite:///x.db").use_database_ssl
        assert Settings(auth_mode="supabase", supabase_url=SUPABASE_URL + "/").supabase_url == SUPABASE_URL


class TestHttpHardening:
    @pytest.fixture
    def prod_client(self) -> TestClient:
        return TestClient(create_app(Settings(**PROD), container_factory=build_container))

    def test_docs_hidden_in_production(self, prod_client: TestClient) -> None:
        with prod_client as c:
            assert c.get("/docs").status_code == 404
            assert c.get("/openapi.json").status_code == 404

    def test_security_headers_and_hsts(self, prod_client: TestClient) -> None:
        with prod_client as c:
            r = c.get("/portfolio")
        assert r.status_code == 401
        h = r.headers
        assert h["X-Content-Type-Options"] == "nosniff"
        assert h["X-Frame-Options"] == "DENY"
        assert h["Referrer-Policy"] == "no-referrer"
        assert h["Cache-Control"] == "no-store"
        assert "default-src 'none'" in h["Content-Security-Policy"]
        assert h["Strict-Transport-Security"].startswith("max-age=")

    def test_cors_allows_only_configured_origin(self, prod_client: TestClient) -> None:
        preflight = {"Access-Control-Request-Method": "GET"}
        with prod_client as c:
            ok = c.options("/portfolio", headers={"Origin": "https://mintbinder.app", **preflight})
            evil = c.options("/portfolio", headers={"Origin": "https://evil.example", **preflight})
        assert ok.headers.get("access-control-allow-origin") == "https://mintbinder.app"
        assert "access-control-allow-origin" not in evil.headers

    def test_docs_have_no_strict_csp_locally(self, client: TestClient) -> None:
        r = client.get("/docs")
        assert r.status_code == 200
        assert "Content-Security-Policy" not in r.headers
        assert r.headers["X-Content-Type-Options"] == "nosniff"
        assert "Strict-Transport-Security" not in client.get("/health").headers


class TestRateLimiter:
    def test_sliding_window(self) -> None:
        now = [0.0]
        limiter = SlidingWindowLimiter(limit=2, window_seconds=60, clock=lambda: now[0])
        assert limiter.hit("a") is None
        assert limiter.hit("a") is None
        assert limiter.hit("a") == 60
        assert limiter.hit("b") is None  # інший ключ
        now[0] = 30
        assert limiter.hit("a") == 30
        now[0] = 60
        assert limiter.hit("a") is None

    def test_disabled_when_zero(self) -> None:
        limiter = SlidingWindowLimiter(limit=0)
        assert all(limiter.hit("a") is None for _ in range(100))

    def test_memory_bounded(self) -> None:
        limiter = SlidingWindowLimiter(limit=1, max_keys=3)
        for i in range(10):
            limiter.hit(str(i))
        assert len(limiter._hits) == 3


@pytest.mark.parametrize(
    ("data", "expected"),
    [
        (b"\xff\xd8\xff\xe0rest", "image/jpeg"),
        (b"\x89PNG\r\n\x1a\nrest", "image/png"),
        (b"GIF87arest", "image/gif"),
        (b"RIFF\x10\x00\x00\x00WEBPVP8 ", "image/webp"),
        (b"RIFF\x10\x00\x00\x00WAVEfmt ", None),
        (b"<svg xmlns='http://www.w3.org/2000/svg'>", None),
        (b"%PDF-1.7", None),
        (b"", None),
    ],
)
def test_sniff_media_type(data: bytes, expected: str | None) -> None:
    assert sniff_media_type(data) == expected


class TestDatabaseOptions:
    def test_production_postgres_uses_tls_and_pool(self) -> None:
        options = db_session.engine_options(Settings(**PROD, db_null_pool=False))
        assert options["connect_args"] == {"ssl": "require"}
        assert options["pool_size"] == 5

    def test_pgbouncer_and_null_pool(self) -> None:
        options = db_session.engine_options(Settings(**PROD, database_pgbouncer=True, db_null_pool=True))
        assert options["connect_args"]["statement_cache_size"] == 0
        assert "pool_size" not in options

    def test_sqlite_has_no_extra_options(self) -> None:
        assert db_session.engine_options(Settings(auth_mode="dev", database_url="sqlite+aiosqlite:///x.db")) == {}

    def test_null_pool_for_short_lived_processes(self) -> None:
        """Міграції й скрипти на продакшн-Postgres: без пулу, але з TLS і сумісністю з PgBouncer.
        Раніше NullPool разом із pool_size давав помилку створення рушія, а міграції йшли без цих опцій."""
        cfg = Settings(**PROD, database_pgbouncer=True, db_null_pool=False)
        options = db_session.engine_options(cfg, null_pool=True)
        assert "pool_size" not in options
        assert options["connect_args"] == {"ssl": "require", "statement_cache_size": 0}
        engine = db_session.make_engine(cfg=cfg, null_pool=True)  # не підключається, лише створює
        assert type(engine.pool).__name__ == "NullPool"
        assert engine.url.drivername == "postgresql+asyncpg"

    def test_url_decides_dialect(self) -> None:
        """Скрипт із SQLite-адресою не отримує Postgres-опцій, навіть якщо налаштування — продакшн."""
        engine = db_session.make_engine("sqlite+aiosqlite:///x.db", cfg=Settings(**PROD), null_pool=True)
        assert engine.url.get_backend_name() == "sqlite"

    def test_migrations_use_shared_engine_factory(self) -> None:
        env = (Path(__file__).parents[2] / "alembic" / "env.py").read_text(encoding="utf-8")
        assert "make_engine(" in env
        assert "async_engine_from_config" not in env

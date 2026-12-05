"""Спільні фікстури.

- БД: тимчасова SQLite або Postgres з TEST_DATABASE_URL (так робить CI). Схему створюють міграції Alembic.
- Зовнішні сервіси підмінюються через app.dependency_overrides — без мережі й без monkeypatch.
"""

import asyncio
import os
import tempfile
from collections.abc import AsyncIterator, Iterator
from pathlib import Path

os.environ["MOCK_MODE"] = "true"
os.environ["AUTH_MODE"] = "dev"  # більшість тестів — через X-User-Id; Supabase JWT — окремі тести з ключами
os.environ["DB_NULL_POOL"] = "true"  # кожен TestClient має свій event loop — без спільного пулу з'єднань
os.environ["RATE_LIMIT_SCAN_PER_MINUTE"] = "100000"
os.environ["RATE_LIMIT_WRITE_PER_MINUTE"] = "100000"
os.environ["FREE_SCANS_PER_MONTH"] = "0"
os.environ["CLAUDE_INPUT_PRICE_PER_MTOK"] = "5"
os.environ["CLAUDE_OUTPUT_PRICE_PER_MTOK"] = "25"
# Не справжній ключ з .env: тести ніколи не витрачають кредити PokemonPriceTracker.
os.environ["POKEMONPRICETRACKER_API_KEY"] = "test-key-not-real"
# Так само для каталогів (ADR-0014): у тестах замість них фейки, запитів до JustTCG і CardSight немає.
os.environ["JUSTTCG_API_KEY"] = "test-key-not-real"
os.environ["CARDSIGHT_API_KEY"] = "test-key-not-real"
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL") or (
    "sqlite+aiosqlite:///" + Path(tempfile.mkdtemp(), "test.db").as_posix()
)

import pytest
from alembic.config import Config
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from alembic import command
from app.api import deps
from app.core.config import settings
from app.db.models import (
    ActivityEvent,
    CacheEntry,
    CardMark,
    Chat,
    ChatMember,
    ChatMessage,
    Event,
    EventAnnouncement,
    EventAttendee,
    EventCohost,
    Friendship,
    PortfolioItem,
    PriceSnapshot,
    Profile,
    ScanLog,
    User,
)
from app.db.session import make_engine
from app.main import create_app
from tests.fakes import FakeCatalog, FakeGradedPrices, FakePrices, FakeRecognizer, FakeSetCatalog

API_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="session", autouse=True)
def migrated_db() -> None:
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.attributes["configure_logger"] = False
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")


async def _wipe() -> None:
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    async with engine.begin() as conn:
        for model in (
            ChatMessage,
            ChatMember,
            Chat,
            EventAnnouncement,
            EventCohost,
            EventAttendee,
            Event,
            Friendship,
            Profile,
            CardMark,
            ActivityEvent,
            ScanLog,
            PortfolioItem,
            PriceSnapshot,
            CacheEntry,
            User,
        ):
            await conn.execute(delete(model))
    await engine.dispose()


@pytest.fixture(autouse=True)
def clean_tables() -> None:
    asyncio.run(_wipe())


@pytest.fixture(scope="session")
def app(migrated_db: None) -> FastAPI:
    return create_app()


@pytest.fixture(scope="session")
def _session_client(app: FastAPI) -> Iterator[TestClient]:
    # Один клієнт на всю сесію = один event loop (важливо для пулу з'єднань asyncpg).
    with TestClient(app) as c:
        yield c


@pytest.fixture
def client(app: FastAPI, _session_client: TestClient) -> Iterator[TestClient]:
    yield _session_client
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def no_graded_source(app: FastAPI) -> None:
    """За замовчуванням джерела graded-цін немає (як без ключа). Мережі в тестах немає."""
    app.dependency_overrides[deps.get_graded_prices] = lambda: None


@pytest.fixture(autouse=True)
def no_external_catalogs(app: FastAPI) -> None:
    """За замовчуванням каталогів категорій немає (як без ключів). Мережі в тестах немає."""
    app.dependency_overrides[deps.get_catalogs] = lambda: {}
    app.dependency_overrides[deps.get_sports_catalog] = lambda: None


@pytest.fixture
def fake_catalogs(app: FastAPI) -> dict[str, FakeSetCatalog]:
    """Pokémon, One Piece і спорт — фейки; решти категорій немає (503 source_not_configured)."""
    fakes = {
        "pokemon": FakeSetCatalog.pokemon(),
        "onepiece": FakeSetCatalog.onepiece(),
        "sports": FakeSetCatalog.sports(),
    }
    app.dependency_overrides[deps.get_catalogs] = lambda: fakes
    app.dependency_overrides[deps.get_sports_catalog] = lambda: fakes["sports"]
    return fakes


@pytest.fixture
def fake_graded(app: FastAPI) -> FakeGradedPrices:
    fake = FakeGradedPrices()
    app.dependency_overrides[deps.get_graded_prices] = lambda: fake
    return fake


@pytest.fixture
def fake_prices(app: FastAPI) -> FakePrices:
    fake = FakePrices()
    app.dependency_overrides[deps.get_prices] = lambda: fake
    return fake


@pytest.fixture
def fake_recognizer(app: FastAPI) -> FakeRecognizer:
    fake = FakeRecognizer()
    app.dependency_overrides[deps.get_recognizer] = lambda: fake
    return fake


@pytest.fixture
def fake_catalog(app: FastAPI) -> FakeCatalog:
    fake = FakeCatalog()
    app.dependency_overrides[deps.get_catalog] = lambda: fake
    return fake


@pytest.fixture
def with_settings(app: FastAPI):  # type: ignore[no-untyped-def]
    """with_settings(free_scans_per_month=2) — змінити налаштування для одного тесту."""

    def apply(**changes: object) -> None:
        patched = settings.model_copy(update=changes)
        app.dependency_overrides[deps.get_settings] = lambda: patched

    return apply


# ---------- Для async-тестів репозиторіїв ----------
@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
async def db_engine() -> AsyncIterator[AsyncEngine]:
    engine = make_engine(null_pool=True)
    yield engine
    await engine.dispose()


@pytest.fixture
async def session(db_engine: AsyncEngine) -> AsyncIterator[AsyncSession]:
    async with async_sessionmaker(db_engine, expire_on_commit=False)() as s:
        yield s

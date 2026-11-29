"""Спільні налаштування тестів.

Тести йдуть на тимчасовій SQLite або на Postgres, якщо задано TEST_DATABASE_URL (так робить CI).
Схему створюють міграції Alembic — тож тести перевіряють і їх.
"""

import asyncio
import os
import tempfile
from pathlib import Path

os.environ["MOCK_MODE"] = "true"
os.environ["ANTHROPIC_API_KEY"] = ""
os.environ["FREE_SCANS_PER_MONTH"] = "0"
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL") or (
    "sqlite+aiosqlite:///" + Path(tempfile.mkdtemp(), "test.db").as_posix()
)

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from alembic import command
from app.core.config import settings
from app.db.models import PortfolioItem, ScanLog, User

API_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="session", autouse=True)
def migrated_db():
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.attributes["configure_logger"] = False
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    yield


@pytest.fixture(autouse=True)
def clean_tables():
    async def wipe():
        engine = create_async_engine(settings.database_url, poolclass=NullPool)
        async with engine.begin() as conn:
            for model in (ScanLog, PortfolioItem, User):
                await conn.execute(delete(model))
        await engine.dispose()

    asyncio.run(wipe())
    yield


@pytest.fixture(scope="session")
def client(migrated_db):
    from app.main import app

    # Один клієнт на всю сесію = один event loop (важливо для пулу з'єднань asyncpg).
    with TestClient(app) as c:
        yield c

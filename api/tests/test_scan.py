import asyncio

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.db.models import ScanLog
from app.schemas import CardReading
from app.services import catalog, scanner
from app.services.scan import scan_cost

USER = {"X-User-Id": "scanner-device-01"}
IMG = {"image": ("card.jpg", b"fake-bytes", "image/jpeg")}


def scan_logs() -> list[ScanLog]:
    async def fetch():
        engine = create_async_engine(settings.database_url, poolclass=NullPool)
        async with engine.connect() as conn:
            rows = (await conn.execute(select(ScanLog).order_by(ScanLog.id))).all()
        await engine.dispose()
        return rows

    return asyncio.run(fetch())


def test_mock_scan_is_logged(client):
    r = client.post("/scan", files=IMG, headers=USER)
    assert r.status_code == 200
    body = r.json()
    assert body["mock"] is True and body["candidates"][0]["id"] == "base1-4"
    logs = scan_logs()
    assert len(logs) == 1 and logs[0].mock is True and logs[0].user_id == USER["X-User-Id"]


@pytest.fixture
def real_scan(monkeypatch):
    """Справжній шлях скану з підміненим Claude і каталогом."""
    monkeypatch.setattr(settings, "mock_mode", False)
    monkeypatch.setattr(settings, "anthropic_api_key", "test-key")
    monkeypatch.setattr(settings, "claude_input_price_per_mtok", 5.0)
    monkeypatch.setattr(settings, "claude_output_price_per_mtok", 25.0)

    async def read_card(image, media_type):
        reading = CardReading(category="pokemon", name="Pikachu", number="58/102", confidence=0.9)
        return scanner.ScanResult(reading=reading, model="claude-test", input_tokens=1500, output_tokens=200)

    async def find_candidates(reading):
        return []

    monkeypatch.setattr(scanner, "read_card", read_card)
    monkeypatch.setattr(catalog, "find_candidates", find_candidates)


def test_real_scan_logs_tokens_and_cost(client, real_scan):
    r = client.post("/scan", files=IMG, headers=USER)
    assert r.status_code == 200
    assert r.json()["mock"] is False and r.json()["scans_left"] is None
    log = scan_logs()[-1]
    assert (log.input_tokens, log.output_tokens, log.model) == (1500, 200, "claude-test")
    assert log.cost_usd == pytest.approx(0.0125)  # (1500·5 + 200·25) / 1M
    assert log.duration_ms is not None


def test_free_scan_limit(client, real_scan, monkeypatch):
    monkeypatch.setattr(settings, "free_scans_per_month", 2)
    assert client.post("/scan", files=IMG, headers=USER).json()["scans_left"] == 1
    assert client.post("/scan", files=IMG, headers=USER).json()["scans_left"] == 0
    r = client.post("/scan", files=IMG, headers=USER)
    assert r.status_code == 429 and "PRO" in r.json()["detail"]
    # Інший користувач має свій ліміт.
    assert client.post("/scan", files=IMG, headers={"X-User-Id": "other-device-02"}).status_code == 200
    # Без X-User-Id при увімкненому ліміті — помилка.
    assert client.post("/scan", files=IMG).status_code == 400


def test_failed_scan_is_logged_and_not_counted(client, real_scan, monkeypatch):
    async def fail(image, media_type):
        raise scanner.ScanError("Не вдалося прочитати картку", 422)

    monkeypatch.setattr(scanner, "read_card", fail)
    monkeypatch.setattr(settings, "free_scans_per_month", 1)
    assert client.post("/scan", files=IMG, headers=USER).status_code == 422
    assert scan_logs()[-1].success is False
    monkeypatch.setattr(scanner, "read_card", real_scan_ok)
    assert client.post("/scan", files=IMG, headers=USER).status_code == 200  # невдалий скан не з'їв ліміт


async def real_scan_ok(image, media_type):
    reading = CardReading(category="pokemon", name="Pikachu", confidence=0.9)
    return scanner.ScanResult(reading=reading, model="claude-test", input_tokens=10, output_tokens=10)


def test_scan_cost_without_prices(monkeypatch):
    monkeypatch.setattr(settings, "claude_input_price_per_mtok", None)
    assert scan_cost(1000, 100) is None


def test_cost_summary_counts_only_real_successful_scans(client, real_scan):
    from sqlalchemy.ext.asyncio import async_sessionmaker

    from app.repositories.scans import cost_summary

    client.post("/scan", files=IMG, headers=USER)
    client.post("/scan", files=IMG, headers=USER)

    async def summary():
        engine = create_async_engine(settings.database_url, poolclass=NullPool)
        async with async_sessionmaker(engine)() as session:
            rows = await cost_summary(session)
        await engine.dispose()
        return rows

    rows = asyncio.run(summary())
    assert len(rows) == 1
    assert rows[0].model == "claude-test" and rows[0].scans == 2
    assert rows[0].avg_cost_usd == pytest.approx(0.0125)
    assert rows[0].total_cost_usd == pytest.approx(0.025)

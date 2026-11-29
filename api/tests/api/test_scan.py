import asyncio
from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.errors import UnprocessableError, UpstreamError
from app.db.models import ScanLog
from tests.fakes import FakeCatalog, FakeRecognizer

USER = {"X-User-Id": "scanner-device-01"}
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
IMG = {"image": ("card.jpg", JPEG, "image/jpeg")}
WithSettings = Callable[..., None]


def scan_logs() -> list[ScanLog]:
    async def fetch() -> list[ScanLog]:
        engine = create_async_engine(settings.database_url, poolclass=NullPool)
        async with async_sessionmaker(engine)() as session:
            rows = (await session.scalars(select(ScanLog).order_by(ScanLog.id))).all()
        await engine.dispose()
        return list(rows)

    return asyncio.run(fetch())


def test_mock_scan_returns_charizard_and_is_logged(client: TestClient) -> None:
    r = client.post("/scan", files=IMG, headers=USER)
    assert r.status_code == 200
    body = r.json()
    assert body["mock"] is True
    assert body["candidates"][0]["id"] == "base1-4"
    assert body["scans_left"] is None
    [log] = scan_logs()
    assert log.mock is True
    assert log.user_id == USER["X-User-Id"]
    assert log.cost_usd is None


def test_scan_without_user_header_works_when_no_limit(client: TestClient) -> None:
    assert client.post("/scan", files=IMG).status_code == 200


def test_scan_rejects_empty_file(client: TestClient) -> None:
    r = client.post("/scan", files={"image": ("card.jpg", b"", "image/jpeg")})
    assert r.status_code == 400
    assert r.json()["detail"] == "Порожній файл"


def test_scan_rejects_too_large_file(client: TestClient, with_settings: WithSettings) -> None:
    with_settings(max_image_mb=0)
    assert client.post("/scan", files=IMG).status_code == 413


def test_scan_requires_file(client: TestClient) -> None:
    assert client.post("/scan").status_code == 422


def test_invalid_user_header(client: TestClient) -> None:
    r = client.post("/scan", files=IMG, headers={"X-User-Id": "short"})
    assert r.status_code == 401
    assert r.headers["WWW-Authenticate"] == "Bearer"


def test_scan_rejects_non_image_even_with_image_content_type(client: TestClient) -> None:
    r = client.post("/scan", files={"image": ("card.jpg", b"%PDF-1.7 not an image", "image/jpeg")})
    assert r.status_code == 415


@pytest.mark.parametrize(
    "payload",
    [b"\x89PNG\r\n\x1a\n" + b"\x00" * 8, b"GIF89a" + b"\x00" * 8, b"RIFF\x00\x00\x00\x00WEBPVP8 "],
)
def test_scan_accepts_supported_formats(client: TestClient, payload: bytes) -> None:
    assert client.post("/scan", files={"image": ("x.bin", payload, "application/octet-stream")}).status_code == 200


def test_real_scan_logs_tokens_and_cost(
    client: TestClient, fake_recognizer: FakeRecognizer, fake_catalog: FakeCatalog
) -> None:
    r = client.post("/scan", files=IMG, headers=USER)
    assert r.status_code == 200
    body = r.json()
    assert body["mock"] is False
    assert body["reading"]["name"] == "Pikachu"
    assert body["candidates"][0]["id"] == "base1-58"
    log = scan_logs()[-1]
    assert (log.input_tokens, log.output_tokens, log.model) == (1500, 200, "claude-test")
    assert log.cost_usd == pytest.approx(0.0125)  # (1500·5 + 200·25) / 1M
    assert log.top_candidate_id == "base1-58"
    assert log.duration_ms is not None


def test_free_scan_limit(
    client: TestClient, fake_recognizer: FakeRecognizer, fake_catalog: FakeCatalog, with_settings: WithSettings
) -> None:
    with_settings(free_scans_per_month=2)
    assert client.post("/scan", files=IMG, headers=USER).json()["scans_left"] == 1
    assert client.post("/scan", files=IMG, headers=USER).json()["scans_left"] == 0
    r = client.post("/scan", files=IMG, headers=USER)
    assert r.status_code == 429
    assert "PRO" in r.json()["detail"]
    assert r.json()["code"] == "free_scan_limit"  # застосунок показує пейвол
    # Інший користувач має свій ліміт.
    assert client.post("/scan", files=IMG, headers={"X-User-Id": "other-device-02"}).status_code == 200
    # Без X-User-Id при увімкненому ліміті — помилка.
    assert client.post("/scan", files=IMG).status_code == 400


def test_failed_recognition_is_logged_and_not_counted(
    client: TestClient, fake_recognizer: FakeRecognizer, fake_catalog: FakeCatalog, with_settings: WithSettings
) -> None:
    with_settings(free_scans_per_month=1)
    fake_recognizer.error = UnprocessableError("Не вдалося прочитати картку")
    r = client.post("/scan", files=IMG, headers=USER)
    assert r.status_code == 422
    assert r.json()["detail"] == "Не вдалося прочитати картку"
    log = scan_logs()[-1]
    assert log.success is False
    assert log.error == "Не вдалося прочитати картку"

    fake_recognizer.error = None
    # Невдалий скан не зменшив ліміт: перший успішний ще дозволено.
    assert client.post("/scan", files=IMG, headers=USER).json()["scans_left"] == 0


def test_catalog_failure_still_returns_reading(
    client: TestClient, fake_recognizer: FakeRecognizer, fake_catalog: FakeCatalog
) -> None:
    fake_catalog.error = UpstreamError("каталог недоступний")
    r = client.post("/scan", files=IMG, headers=USER)
    assert r.status_code == 200
    assert r.json()["candidates"] == []
    assert r.json()["reading"]["name"] == "Pikachu"

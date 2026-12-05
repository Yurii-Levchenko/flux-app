from datetime import date, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.db.models import PriceSnapshot
from app.repositories.prices import PriceSnapshotRepository
from app.schemas import PricePoint, PriceResponse
from app.services.price_history import PriceHistoryService, SnapshotRunner, snapshots_of, today
from app.services.pricing import CARDMARKET_USD, cardmarket_trend
from tests.fakes import FakePrices, FakeSetCatalog

ALICE = {"X-User-Id": "alice-device-0001"}


@pytest.fixture
def runner(app: FastAPI) -> SnapshotRunner:
    """Свіжий щоденний прохід на кожен тест: інакше «сьогодні вже було» з попереднього тесту."""
    fresh = SnapshotRunner()
    app.state.container.snapshots = fresh
    return fresh


def series(client: TestClient, card_id: str, **params: Any) -> list[dict[str, Any]]:
    r = client.get(f"/price-history/{card_id}", params=params)
    assert r.status_code == 200
    return r.json()["series"]  # type: ignore[no-any-return]


def test_price_view_records_snapshot_once_a_day(client: TestClient, fake_prices: FakePrices) -> None:
    client.get("/price/base1-4")
    client.get("/price/base1-4")
    got = series(client, "base1-4")
    assert {(s["source"], s["variant"], s["currency"]) for s in got} == {
        ("TCGplayer (via TCGdex)", "holofoil", "USD"),
        ("Cardmarket (via TCGdex)", "normal", "EUR"),
    }
    assert all(s["points"] == [{"day": today().isoformat(), "market": s["points"][0]["market"]}] for s in got)
    body = client.get("/price-history/base1-4").json()
    assert body["since"] == today().isoformat()


def test_history_empty(client: TestClient) -> None:
    assert client.get("/price-history/base1-4").json() == {"card_id": "base1-4", "since": None, "series": []}


def test_history_days_validated(client: TestClient) -> None:
    assert client.get("/price-history/base1-4", params={"days": 0}).status_code == 422


def test_other_games_not_recorded(
    client: TestClient, fake_prices: FakePrices, fake_catalogs: dict[str, FakeSetCatalog]
) -> None:
    r = client.get("/price/op-shanks", params={"category": "onepiece"})
    assert r.status_code == 200
    assert series(client, "op-shanks") == []


def test_daily_snapshot_covers_collections_and_wishlists(
    client: TestClient, fake_prices: FakePrices, runner: SnapshotRunner
) -> None:
    client.post("/portfolio", json={"card_id": "base1-4"}, headers=ALICE)
    client.put("/marks/sv1-1", json={"saved": True}, headers=ALICE)
    fake_prices.calls.clear()

    r = client.post("/price-history/snapshot")
    assert r.status_code == 202
    assert r.json() == {"started": True, "cards": 2}
    assert sorted(fake_prices.calls) == ["base1-4", "sv1-1"]
    assert len(series(client, "base1-4")) == 2
    assert len(series(client, "sv1-1")) == 2

    again = client.post("/price-history/snapshot")
    assert again.json() == {"started": False, "cards": 2}


def test_daily_snapshot_skips_cards_already_recorded(
    client: TestClient, fake_prices: FakePrices, runner: SnapshotRunner
) -> None:
    client.post("/portfolio", json={"card_id": "base1-4"}, headers=ALICE)
    client.get("/price/base1-4")  # уже записано переглядом
    fake_prices.calls.clear()
    client.post("/price-history/snapshot")
    assert fake_prices.calls == []


def test_daily_snapshot_source_down(client: TestClient, fake_prices: FakePrices, runner: SnapshotRunner) -> None:
    client.post("/portfolio", json={"card_id": "base1-4"}, headers=ALICE)
    fake_prices.broken.add("base1-4")
    assert client.post("/price-history/snapshot").status_code == 202
    assert series(client, "base1-4") == []


# ---------- Сервіс і репозиторій ----------


def priced(*points: PricePoint, card_id: str = "x-1") -> PriceResponse:
    return PriceResponse(card_id=card_id, name="X", raw=list(points))


def test_converted_eur_is_not_a_snapshot() -> None:
    p = priced(
        PricePoint(source="Cardmarket (via TCGdex)", currency="EUR", market=10, variant="normal"),
        PricePoint(source=CARDMARKET_USD, currency="USD", market=11.6, variant="normal"),
        PricePoint(source="TCGplayer (via TCGdex)", currency="USD", market=None),
    )
    assert [s.source for s in snapshots_of(p, date(2026, 12, 5))] == ["Cardmarket (via TCGdex)"]


@pytest.mark.anyio
async def test_history_window_and_grouping(session: AsyncSession) -> None:
    service = PriceHistoryService(PriceSnapshotRepository(session))
    point = PricePoint(source="TCGplayer (via TCGdex)", currency="USD", market=5, variant="holofoil")
    for days_ago, market in ((400, 1.0), (20, 4.0), (1, 5.0)):
        p = priced(point.model_copy(update={"market": market}))
        assert await service.record(p, today() - timedelta(days=days_ago))
    got = await service.history("x-1", 30)
    assert got.since == today() - timedelta(days=20)
    assert [pt.market for pt in got.series[0].points] == [4.0, 5.0]


@pytest.mark.anyio
async def test_record_skips_empty_and_other_games(session: AsyncSession) -> None:
    service = PriceHistoryService(PriceSnapshotRepository(session))
    assert not await service.record(priced())
    other = priced(PricePoint(source="JustTCG", currency="USD", market=1)).model_copy(update={"category": "magic"})
    assert not await service.record(other)


@pytest.mark.anyio
async def test_duplicate_day_is_rejected_quietly(session: AsyncSession) -> None:
    repo = PriceSnapshotRepository(session)
    row = {"card_id": "x-1", "day": today(), "source": "S", "variant": "normal", "currency": "USD", "market": 1}
    assert await repo.add([PriceSnapshot(**row)])
    assert not await repo.add([PriceSnapshot(**row)])


@pytest.mark.anyio
async def test_record_survives_db_errors(session: AsyncSession) -> None:
    class Broken(PriceSnapshotRepository):
        async def has_day(self, card_id: str, day: date) -> bool:
            raise RuntimeError("db down")

    service = PriceHistoryService(Broken(session))
    assert not await service.record(priced(PricePoint(source="S", currency="USD", market=1)))


@pytest.mark.anyio
async def test_runner_counts(db_engine: AsyncEngine) -> None:
    factory = async_sessionmaker(db_engine, expire_on_commit=False)
    runner = SnapshotRunner()
    assert runner.claim(today())
    assert not runner.claim(today())
    assert await runner.run(FakePrices(), factory) == (0, 0)  # у колекціях нічого немає


# ---------- Тренд Cardmarket ----------
def test_cardmarket_trend() -> None:
    t = cardmarket_trend({"unit": "EUR", "avg1": 200, "avg7": 326.5, "avg30": 381.24, "trend": 372.28})
    assert t is not None
    assert (t.currency, t.avg1, t.avg7, t.avg30, t.trend) == ("EUR", 200, 326.5, 381.24, 372.28)


def test_cardmarket_trend_holo_fallback() -> None:
    t = cardmarket_trend({"avg1": None, "avg7-holo": 129.55, "avg30-holo": 202.71, "trend-holo": 123.63})
    assert t is not None
    assert (t.avg7, t.avg30, t.trend, t.currency) == (129.55, 202.71, 123.63, "EUR")


def test_cardmarket_trend_needs_two_values() -> None:
    assert cardmarket_trend({"trend": 400}) is None
    assert cardmarket_trend({}) is None


def test_fx_rate_from_settings(client: TestClient) -> None:
    r = client.get("/fx")
    assert r.status_code == 200
    assert r.json()["eur_usd"] > 0

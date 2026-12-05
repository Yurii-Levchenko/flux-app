"""Історія цін (Trader): власні щоденні знімки ринкової ціни, бо безкоштовні джерела історії не дають.

Знімок пишемо, коли хтось відкриває ціну картки (/price), і раз на добу для всіх карток із колекцій і вішлістів
(POST /price-history/snapshot — його викликає щоденна задача GitHub Actions). За день — один знімок на картку.
"""

import asyncio
import logging
from collections import defaultdict
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.models import PriceSnapshot
from app.repositories.prices import PriceSnapshotRepository
from app.schemas import HistoryPoint, PriceHistoryResponse, PriceResponse, PriceSeries
from app.services.ports import PriceProvider
from app.services.pricing import CARDMARKET_USD

log = logging.getLogger("flux.price_history")

SNAPSHOT_CONCURRENCY = 4  # TCGdex безкоштовний — не навалюємось сотнями паралельних запитів


def today() -> date:
    return datetime.now(UTC).date()


def snapshots_of(price: PriceResponse, day: date) -> list[PriceSnapshot]:
    """Справжні ринкові ціни джерел. Перерахунок EUR→USD за курсом з налаштувань — не ринкова ціна, не пишемо."""
    return [
        PriceSnapshot(
            card_id=price.card_id,
            day=day,
            source=p.source,
            variant=p.variant or "normal",
            currency=p.currency,
            market=p.market,
        )
        for p in price.raw
        if p.market and p.source != CARDMARKET_USD
    ]


class PriceHistoryService:
    def __init__(self, repo: PriceSnapshotRepository) -> None:
        self._repo = repo

    async def record(self, price: PriceResponse, day: date | None = None) -> bool:
        """Знімок ціни за сьогодні, якщо його ще немає. Помилки не ламають відповідь /price — лише лог."""
        if price.category != "pokemon":
            return False
        day = day or today()
        rows = snapshots_of(price, day)
        try:
            if not rows or await self._repo.has_day(price.card_id, day):
                return False
            return await self._repo.add(rows)
        except Exception:  # знімок — побічна дія; БД недоступна не має ховати ціну від людини
            log.exception("price snapshot failed for %s", price.card_id)
            return False

    async def history(self, card_id: str, days: int) -> PriceHistoryResponse:
        rows = await self._repo.history(card_id, today() - timedelta(days=days))
        grouped: dict[tuple[str, str, str], list[HistoryPoint]] = defaultdict(list)
        for r in rows:
            grouped[(r.source, r.variant, r.currency)].append(HistoryPoint(day=r.day, market=r.market))
        series = [
            PriceSeries(source=source, variant=variant, currency=currency, points=points)
            for (source, variant, currency), points in grouped.items()
        ]
        return PriceHistoryResponse(card_id=card_id, since=rows[0].day if rows else None, series=series)


class SnapshotRunner:
    """Щоденний прохід. Один на процес за добу: повторний виклик того ж дня нічого не запускає."""

    def __init__(self) -> None:
        self._last: date | None = None

    def claim(self, day: date) -> bool:
        if self._last == day:
            return False
        self._last = day
        return True

    async def run(
        self, prices: PriceProvider, session_factory: Callable[[], AsyncSession], day: date | None = None
    ) -> tuple[int, int]:
        """(записано, помилок). Кожна картка — своя сесія: паралельні запити не ділять одну транзакцію."""
        day = day or today()
        async with session_factory() as session:
            repo = PriceSnapshotRepository(session)
            done = await repo.cards_on(day)
            todo = [c for c in await repo.tracked_card_ids() if c not in done]
        gate = asyncio.Semaphore(SNAPSHOT_CONCURRENCY)
        written = failed = 0

        async def one(card_id: str) -> None:
            nonlocal written, failed
            async with gate:
                try:
                    price = await prices.get_price(card_id)
                except AppError as e:  # картки немає в каталозі (інша гра у вішлісті) або джерело впало
                    log.info("snapshot skipped for %s: %s", card_id, e.message)
                    failed += 1
                    return
                async with session_factory() as session:
                    if await PriceHistoryService(PriceSnapshotRepository(session)).record(price, day):
                        written += 1

        await asyncio.gather(*(one(c) for c in todo))
        log.info("price snapshots %s: written=%d failed=%d of %d", day, written, failed, len(todo))
        return written, failed

"""Вартість сканів для юніт-економіки.

Запуск з папки api/:  python -m app.scripts.scan_costs [--days 30]
Рахує лише справжні (не тестові) успішні скани. Вартість з'являється, якщо в .env задано
CLAUDE_INPUT_PRICE_PER_MTOK і CLAUDE_OUTPUT_PRICE_PER_MTOK.
"""

import argparse
import asyncio
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.db.session import make_engine
from app.repositories.scans import CostRow, ScanLogRepository


def _fmt(v: float | None, pattern: str) -> str:
    return "—" if v is None else pattern.format(v)


def format_report(rows: Sequence[CostRow], days: int | None) -> list[str]:
    period = f"за останні {days} дн." if days else "за весь час"
    if not rows:
        return [f"Справжніх сканів {period} немає."]
    return [f"Скани {period}:"] + [
        f"  {r.model}: {r.scans} сканів, "
        f"середня вартість {_fmt(r.avg_cost_usd, '${:.4f}')}, усього {_fmt(r.total_cost_usd, '${:.2f}')}, "
        f"токени in/out {_fmt(r.avg_input_tokens, '{:.0f}')}/{_fmt(r.avg_output_tokens, '{:.0f}')}, "
        f"час {_fmt(r.avg_duration_ms, '{:.0f}')} мс"
        for r in rows
    ]


async def load_rows(days: int | None, database_url: str = settings.database_url) -> list[CostRow]:
    """Разовий CLI-запуск: власний рушій без пулу, щоб не ділити з'єднання із застосунком."""
    since = datetime.now(UTC) - timedelta(days=days) if days else None
    engine = make_engine(database_url, poolclass=NullPool)
    try:
        async with async_sessionmaker(engine)() as session:
            return await ScanLogRepository(session).cost_summary(since)
    finally:
        await engine.dispose()


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--days", type=int, default=None, help="Період у днях; без параметра — весь час")
    days = parser.parse_args(argv).days
    for line in format_report(asyncio.run(load_rows(days)), days):
        print(line)  # noqa: T201 — консольний звіт


if __name__ == "__main__":
    main()

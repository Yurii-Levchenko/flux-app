"""Термін зберігання даних: знеособити журнал сканів, старший за N днів (за замовчуванням 365).

Запуск з папки api/:  python -m app.scripts.retention [--days 365]
На сервері — щоденна cron-задача (Render Cron Job).
"""

import argparse
import asyncio
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker
from sqlalchemy.pool import NullPool

from app.db.session import make_engine
from app.repositories.scans import ScanLogRepository

DEFAULT_RETENTION_DAYS = 365


async def anonymize(days: int, database_url: str | None = None) -> int:
    cutoff = datetime.now(UTC) - timedelta(days=days)
    engine = make_engine(database_url, poolclass=NullPool)
    try:
        async with async_sessionmaker(engine)() as session:
            return await ScanLogRepository(session).anonymize_older_than(cutoff)
    finally:
        await engine.dispose()


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--days", type=int, default=DEFAULT_RETENTION_DAYS)
    days = parser.parse_args(argv).days
    count = asyncio.run(anonymize(days))
    print(f"Знеособлено записів журналу сканів, старших за {days} дн.: {count}")  # noqa: T201


if __name__ == "__main__":
    main()

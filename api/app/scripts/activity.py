"""Продуктова статистика з бекенду: активні користувачі, воронка «вхід → скан → портфель», ліміти.

Запуск з папки api/:  python -m app.scripts.activity [--days 7]
"""

import argparse
import asyncio
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker
from sqlalchemy.pool import NullPool

from app.db.session import make_engine
from app.repositories.activity import ActivityRepository, EventStat
from app.services.activity import Event


@dataclass(frozen=True)
class ActivityReport:
    days: int
    active_users: int
    events: list[EventStat]

    def users(self, event: Event) -> int:
        return next((e.users for e in self.events if e.name == event.value), 0)

    def count(self, event: Event) -> int:
        return next((e.events for e in self.events if e.name == event.value), 0)


def format_report(r: ActivityReport) -> list[str]:
    scanners = r.users(Event.SCAN_COMPLETED)
    collectors = r.users(Event.PORTFOLIO_ITEM_ADDED)
    conversion = f"{collectors / scanners:.0%}" if scanners else "—"
    lines = [
        f"Активність за {r.days} дн.:",
        f"  активних користувачів: {r.active_users}, нових: {r.users(Event.USER_SIGNED_UP)}",
        f"  сканів: {r.count(Event.SCAN_COMPLETED)} (користувачів: {scanners}), невдалих: {r.count(Event.SCAN_FAILED)}",
        f"  додали в портфель: {collectors} користувачів — конверсія зі скану {conversion}",
        f"  уперлися в ліміт Free: {r.users(Event.SCAN_LIMIT_REACHED)} користувачів",
        "  усі події:",
    ]
    lines += [f"    {e.name}: {e.events} подій, {e.users} користувачів" for e in r.events] or ["    —"]
    return lines


async def load(days: int, database_url: str | None = None) -> ActivityReport:
    since = datetime.now(UTC) - timedelta(days=days)
    engine = make_engine(database_url, poolclass=NullPool)
    try:
        async with async_sessionmaker(engine)() as session:
            repo = ActivityRepository(session)
            return ActivityReport(days, await repo.active_users_since(since), await repo.stats_since(since))
    finally:
        await engine.dispose()


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--days", type=int, default=7)
    days = parser.parse_args(argv).days
    for line in format_report(asyncio.run(load(days))):
        print(line)  # noqa: T201 — консольний звіт


if __name__ == "__main__":
    main()

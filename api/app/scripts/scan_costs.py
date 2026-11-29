"""Вартість сканів для юніт-економіки.

Запуск з папки api/:  python -m app.scripts.scan_costs [--days 30]
Рахує лише справжні (не тестові) успішні скани. Вартість з'являється, якщо в .env задано
CLAUDE_INPUT_PRICE_PER_MTOK і CLAUDE_OUTPUT_PRICE_PER_MTOK.
"""

import argparse
import asyncio
from datetime import UTC, datetime, timedelta

from app.db.session import SessionLocal, engine
from app.repositories.scans import cost_summary


def _fmt(v: float | None, pattern: str) -> str:
    return "—" if v is None else pattern.format(v)


async def main(days: int | None) -> None:
    since = datetime.now(UTC) - timedelta(days=days) if days else None
    async with SessionLocal() as session:
        rows = await cost_summary(session, since)
    await engine.dispose()

    period = f"за останні {days} дн." if days else "за весь час"
    if not rows:
        print(f"Справжніх сканів {period} немає.")
        return
    print(f"Скани {period}:")
    for r in rows:
        print(
            f"  {r.model}: {r.scans} сканів, "
            f"середня вартість {_fmt(r.avg_cost_usd, '${:.4f}')}, усього {_fmt(r.total_cost_usd, '${:.2f}')}, "
            f"токени in/out {_fmt(r.avg_input_tokens, '{:.0f}')}/{_fmt(r.avg_output_tokens, '{:.0f}')}, "
            f"час {_fmt(r.avg_duration_ms, '{:.0f}')} мс"
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--days", type=int, default=None, help="Період у днях; без параметра — весь час")
    asyncio.run(main(parser.parse_args().days))

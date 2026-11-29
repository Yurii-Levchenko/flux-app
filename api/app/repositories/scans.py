from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ScanLog


def month_start(now: datetime | None = None) -> datetime:
    now = now or datetime.now(UTC)
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


class ScanLogRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, log: ScanLog) -> ScanLog:
        self._session.add(log)
        await self._session.commit()
        return log

    async def count_billable_since(self, user_id: str, since: datetime) -> int:
        """Справжні (не тестові) успішні скани користувача — саме їх рахує ліміт Free."""
        stmt = select(func.count(ScanLog.id)).where(
            ScanLog.user_id == user_id,
            ScanLog.mock.is_(False),
            ScanLog.success.is_(True),
            ScanLog.created_at >= since,
        )
        return int(await self._session.scalar(stmt) or 0)

    async def list_for_user(self, user_id: str, limit: int = 1000) -> Sequence[ScanLog]:
        stmt = select(ScanLog).where(ScanLog.user_id == user_id).order_by(ScanLog.created_at.desc()).limit(limit)
        return (await self._session.scalars(stmt)).all()

    async def anonymize_older_than(self, cutoff: datetime) -> int:
        """Відв'язує старі скани від користувачів (термін зберігання); статистика вартості лишається."""
        result = await self._session.execute(
            update(ScanLog).where(ScanLog.created_at < cutoff, ScanLog.user_id.is_not(None)).values(user_id=None)
        )
        await self._session.commit()
        return int(getattr(result, "rowcount", 0) or 0)

    async def cost_summary(self, since: datetime | None = None) -> list["CostRow"]:
        stmt = (
            select(
                ScanLog.model,
                func.count(ScanLog.id),
                func.avg(ScanLog.cost_usd),
                func.sum(ScanLog.cost_usd),
                func.avg(ScanLog.input_tokens),
                func.avg(ScanLog.output_tokens),
                func.avg(ScanLog.duration_ms),
            )
            .where(ScanLog.mock.is_(False), ScanLog.success.is_(True))
            .group_by(ScanLog.model)
        )
        if since is not None:
            stmt = stmt.where(ScanLog.created_at >= since)
        rows = (await self._session.execute(stmt)).all()
        return [CostRow(r[0], int(r[1]), *(_num(v) for v in r[2:])) for r in rows]


@dataclass
class CostRow:
    model: str | None
    scans: int
    avg_cost_usd: float | None
    total_cost_usd: float | None
    avg_input_tokens: float | None
    avg_output_tokens: float | None
    avg_duration_ms: float | None


def _num(v: object) -> float | None:
    return None if v is None else float(v)  # type: ignore[arg-type]

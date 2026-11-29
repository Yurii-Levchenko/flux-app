from typing import Any

from fastapi import APIRouter
from sqlalchemy import text

from app.api.deps import SessionDep, SettingsDep

router = APIRouter(tags=["service"])


@router.get("/health")
async def health(session: SessionDep, settings: SettingsDep) -> dict[str, Any]:
    """Чи живий сервер і БД; чи увімкнено тестовий режим скану."""
    await session.execute(text("SELECT 1"))
    return {"status": "ok", "mock_mode": settings.scan_is_mock, "database": "ok"}

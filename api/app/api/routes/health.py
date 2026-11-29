"""Перевірки стану для оркестратора (Render, Docker, k8s) і моніторингу.

- /health/live  — процес живий (без залежностей). Не пройшов → контейнер перезапускають.
- /health/ready — готовий приймати трафік (БД відповідає). Не пройшов → трафік не надсилають.
- /health       — те саме, що ready (зворотна сумісність).
"""

import asyncio
import logging
from typing import Any

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api.deps import SessionDep, SettingsDep
from app.main_version import VERSION

router = APIRouter(prefix="/health", tags=["service"])
log = logging.getLogger("flux.health")
DB_CHECK_TIMEOUT_SECONDS = 2.0


@router.get("/live")
async def live() -> dict[str, str]:
    return {"status": "ok", "version": VERSION}


@router.get("/ready", response_model=None)
@router.get("", response_model=None, include_in_schema=False)
async def ready(session: SessionDep, settings: SettingsDep) -> dict[str, Any] | JSONResponse:
    try:
        await asyncio.wait_for(session.execute(text("SELECT 1")), timeout=DB_CHECK_TIMEOUT_SECONDS)
    except Exception as e:
        log.error("readiness: database check failed: %s", type(e).__name__)  # noqa: TRY400 — без стектрейсу
        return JSONResponse(
            status_code=503,
            content={"status": "unavailable", "database": "error", "code": "database_unavailable"},
        )
    return {"status": "ok", "version": VERSION, "mock_mode": settings.scan_is_mock, "database": "ok"}

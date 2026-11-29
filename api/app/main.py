"""Flux API — бекенд MVP. Контракт: /docs (Swagger), /openapi.json, api/CONTRACT.md."""

import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import grading, health, portfolio, prices, scan
from app.core.config import settings
from app.core.logging import request_id_var, setup_logging
from app.db.session import engine

setup_logging(settings.log_level)
log = logging.getLogger("flux.api")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    log.info("start: env=%s, db=%s, mock_scan=%s", settings.environment, engine.url.drivername, settings.scan_is_mock)
    yield
    await engine.dispose()


def create_app() -> FastAPI:
    app = FastAPI(
        title="Flux API",
        version="0.3.0",
        description="AI-сканер колекційних карток: скан, ціна, порада щодо грейду, портфель.",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID"],
    )

    @app.middleware("http")
    async def request_context(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        rid = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
        # Не скидаємо: кожен запит виконується у власному контексті, а обробник 500 читає ID пізніше.
        request_id_var.set(rid)
        started = time.perf_counter()
        response = await call_next(request)
        response.headers["X-Request-ID"] = rid
        log.info(
            "%s %s → %s (%d ms) [%s]",
            request.method,
            request.url.path,
            response.status_code,
            (time.perf_counter() - started) * 1000,
            rid,
        )
        return response

    @app.exception_handler(Exception)
    async def unhandled(request: Request, exc: Exception) -> JSONResponse:
        rid = request_id_var.get()
        log.exception("unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=500,
            content={"detail": "Внутрішня помилка сервера", "request_id": rid},
            headers={"X-Request-ID": rid},
        )

    for module in (health, scan, prices, grading, portfolio):
        app.include_router(module.router)
    return app


app = create_app()

"""Flux API — бекенд MVP. Контракт: /docs (Swagger), /openapi.json, api/CONTRACT.md."""

import logging
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import account, grading, health, portfolio, prices, scan
from app.container import Container, build_container
from app.core.config import Settings, settings
from app.core.errors import AppError
from app.core.logging import request_id_var, setup_logging
from app.core.middleware import RequestContextMiddleware
from app.core.security_headers import SecurityHeadersMiddleware
from app.db.session import engine

log = logging.getLogger("flux.api")
VERSION = "0.5.0"


def create_app(
    app_settings: Settings = settings, container_factory: Callable[[Settings], Container] = build_container
) -> FastAPI:
    setup_logging(app_settings.log_level)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        container = container_factory(app_settings)
        app.state.container = container
        log.info(
            "start: env=%s, db=%s, mock_scan=%s",
            app_settings.environment,
            engine.url.drivername,
            app_settings.scan_is_mock,
        )
        try:
            yield
        finally:
            await container.aclose()
            await engine.dispose()

    app = FastAPI(
        title="Flux API",
        version=VERSION,
        description="AI-сканер колекційних карток: скан, ціна, порада щодо грейду, портфель.",
        lifespan=lifespan,
        # У продакшні схема API не публікується: менше розвідданих для атакувальника (OWASP A02).
        docs_url="/docs" if app_settings.show_docs else None,
        redoc_url=None,
        openapi_url="/openapi.json" if app_settings.show_docs else None,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.cors_origin_list,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID", "X-User-Id"],
        expose_headers=["X-Request-ID", "Retry-After"],
    )
    app.add_middleware(SecurityHeadersMiddleware, hsts=app_settings.is_production)
    app.add_middleware(RequestContextMiddleware)

    @app.exception_handler(AppError)
    async def app_error(_: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message}, headers=exc.headers)

    @app.exception_handler(Exception)
    async def unhandled(request: Request, _: Exception) -> JSONResponse:
        rid = request_id_var.get()
        log.exception("unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=500,
            content={"detail": "Внутрішня помилка сервера", "request_id": rid},
            headers={"X-Request-ID": rid},
        )

    for module in (health, scan, prices, grading, portfolio, account):
        app.include_router(module.router)
    return app


app = create_app()

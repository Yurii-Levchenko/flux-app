"""Flux API — бекенд MVP. Контракт: /docs (Swagger), /openapi.json, api/CONTRACT.md."""

import logging
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from opentelemetry.sdk.trace.export import SpanExporter

from app.api.routes import account, catalog, chats, events, grading, health, metrics, portfolio, prices, scan, social
from app.container import Container, build_container
from app.core.config import Settings, settings
from app.core.error_handlers import register_error_handlers
from app.core.security_headers import SecurityHeadersMiddleware
from app.db.session import engine
from app.main_version import VERSION
from app.observability.logging import setup_logging
from app.observability.middleware import RequestContextMiddleware
from app.observability.telegram import TelegramAlertHandler, telegram_sender
from app.observability.tracing import setup_tracing

log = logging.getLogger("flux.api")


def _alert_handlers(cfg: Settings) -> list[logging.Handler]:
    if not (cfg.telegram_enabled and cfg.telegram_bot_token and cfg.telegram_chat_id):
        return []
    send = telegram_sender(cfg.telegram_bot_token.get_secret_value(), cfg.telegram_chat_id)
    return [TelegramAlertHandler(send=send, environment=cfg.environment, dedupe_seconds=cfg.telegram_dedupe_seconds)]


def _send_test_alert(cfg: Settings) -> None:
    """Тестовий алерт тим самим шляхом, що й справжні помилки: логер → TelegramAlertHandler → бот."""
    if not cfg.telegram_enabled:
        log.warning("TELEGRAM_TEST_ALERT увімкнено, але TELEGRAM_BOT_TOKEN або TELEGRAM_CHAT_ID не задані")
        return
    logging.getLogger("flux.alerts").error(
        "Тестовий алерт: сповіщення працюють (версія %s). Це не збій. Вимкни TELEGRAM_TEST_ALERT.", VERSION
    )


def create_app(
    app_settings: Settings = settings,
    container_factory: Callable[[Settings], Container] = build_container,
    span_exporter: SpanExporter | None = None,
) -> FastAPI:
    setup_logging(app_settings.log_level, app_settings.log_format, _alert_handlers(app_settings))

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        container = container_factory(app_settings)
        app.state.container = container
        log.info(
            "start: version=%s env=%s db=%s mock_scan=%s auth=%s auth_admin=%s",
            VERSION,
            app_settings.environment,
            engine.url.drivername,
            app_settings.scan_is_mock,
            app_settings.auth_mode,
            container.auth_admin is not None,  # False — DELETE /me не видаляє вхід у Supabase Auth
        )
        if app_settings.telegram_test_alert:
            _send_test_alert(app_settings)
        try:
            yield
        finally:
            log.info("shutdown")
            await container.aclose()
            await engine.dispose()
            if tracer_provider is not None:
                tracer_provider.shutdown()  # дописати буфер спанів перед зупинкою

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
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID", "X-User-Id", "X-Device-Id"],
        expose_headers=["X-Request-ID", "Retry-After"],
    )
    app.add_middleware(SecurityHeadersMiddleware, hsts=app_settings.is_production)
    app.add_middleware(RequestContextMiddleware)
    register_error_handlers(app)

    for module in (health, metrics, scan, prices, catalog, grading, portfolio, account, social, events, chats):
        app.include_router(module.router)
    app.include_router(chats.avatars)

    tracer_provider = setup_tracing(app, engine, app_settings, exporter=span_exporter)
    return app


app = create_app()

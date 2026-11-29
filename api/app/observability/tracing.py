"""Розподілений трейсинг OpenTelemetry. Вмикається змінною OTEL_EXPORTER_OTLP_ENDPOINT.

Куди відправляти: Grafana Cloud (Tempo), Jaeger, Honeycomb — будь-що з OTLP/HTTP.
Автоматичні спани: вхідні HTTP-запити (FastAPI), SQL (SQLAlchemy), вихідні HTTP (httpx → TCGdex, JWKS).
Ручні спани: етапи скану (`scan.recognize`, `scan.catalog`).
"""

import logging

from fastapi import FastAPI
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor
from opentelemetry.sdk.resources import SERVICE_NAME, Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor, SpanExporter
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import Settings

log = logging.getLogger("flux.tracing")
EXCLUDED_URLS = "health,metrics"  # пробні запити й збір метрик не засмічують трейси


def setup_tracing(
    app: FastAPI, engine: AsyncEngine, settings: Settings, exporter: SpanExporter | None = None
) -> TracerProvider | None:
    """Повертає провайдер (щоб закрити при зупинці) або None, якщо трейсинг вимкнено."""
    if exporter is None:
        if not settings.otel_exporter_otlp_endpoint:
            return None
        headers = _parse_headers(settings.otel_headers_value)
        exporter = OTLPSpanExporter(endpoint=settings.otel_exporter_otlp_endpoint, headers=headers)

    provider = TracerProvider(
        resource=Resource.create(
            {SERVICE_NAME: settings.otel_service_name, "deployment.environment": settings.environment}
        )
    )
    provider.add_span_processor(BatchSpanProcessor(exporter))
    FastAPIInstrumentor.instrument_app(app, tracer_provider=provider, excluded_urls=EXCLUDED_URLS)
    SQLAlchemyInstrumentor().instrument(engine=engine.sync_engine, tracer_provider=provider)
    HTTPXClientInstrumentor().instrument(tracer_provider=provider)
    trace.set_tracer_provider(provider)
    log.info("tracing enabled: service=%s", settings.otel_service_name)
    return provider


def _parse_headers(raw: str | None) -> dict[str, str]:
    """'Authorization=Basic abc,X-Scope=1' → словник (формат OTEL_EXPORTER_OTLP_HEADERS)."""
    if not raw:
        return {}
    pairs = (item.split("=", 1) for item in raw.split(",") if "=" in item)
    return {k.strip(): v.strip() for k, v in pairs}

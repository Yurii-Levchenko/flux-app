"""Контекст поточного запиту для логів і метрик: request_id, псевдонім користувача, trace_id."""

import hashlib
from contextvars import ContextVar

from opentelemetry import trace

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")
user_ref_var: ContextVar[str] = ContextVar("user_ref", default="-")


def user_ref(user_id: str) -> str:
    """Псевдонім користувача для логів: стабільний (видно активність однієї людини), але не сам ID.
    Після видалення акаунта зв'язати логи з людиною неможливо."""
    return hashlib.sha256(user_id.encode()).hexdigest()[:12]


def trace_ids() -> tuple[str, str] | None:
    """(trace_id, span_id) активного спану OpenTelemetry або None, якщо трейсинг вимкнено."""
    ctx = trace.get_current_span().get_span_context()
    if not ctx.is_valid:
        return None
    return format(ctx.trace_id, "032x"), format(ctx.span_id, "016x")

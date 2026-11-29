"""Логи: текст локально, JSON у продакшні (Filebeat / Grafana Loki / Better Stack читають stdout).

Кожен рядок має request_id, псевдонім користувача й trace_id (якщо увімкнено трейсинг).
Токени, email і повні ID користувачів у лог не пишемо.
"""

import json
import logging
from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Any, Literal

from app.observability.context import request_id_var, trace_ids, user_ref_var

LogFormat = Literal["text", "json"]
# Стандартні атрибути LogRecord — решта (extra=...) іде в JSON як поля.
_RESERVED = set(logging.LogRecord("", 0, "", 0, "", None, None).__dict__) | {"message", "asctime"}


class ContextFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = request_id_var.get()
        record.user = user_ref_var.get()
        ids = trace_ids()
        record.trace_id, record.span_id = ids if ids else ("-", "-")
        return True


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "ts": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
        }
        payload.update({k: v for k, v in record.__dict__.items() if k not in _RESERVED and v not in (None, "-")})
        if record.exc_info:
            payload["exc_type"] = record.exc_info[0].__name__ if record.exc_info[0] else None
            payload["exc"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False, default=str)


TEXT_FORMAT = "%(asctime)s %(levelname)s [%(request_id)s] %(name)s: %(message)s"


def setup_logging(level: str = "INFO", fmt: LogFormat = "text", extra_handlers: Iterable[logging.Handler] = ()) -> None:
    handler = logging.StreamHandler()
    handler.addFilter(ContextFilter())
    handler.setFormatter(JsonFormatter() if fmt == "json" else logging.Formatter(TEXT_FORMAT))
    root = logging.getLogger()
    root.handlers = [handler]
    for extra in extra_handlers:
        extra.addFilter(ContextFilter())
        root.addHandler(extra)
    root.setLevel(level.upper())
    # Свій access-лог пише middleware (з request_id, маршрутом і часом); стандартний uvicorn — дублікат.
    logging.getLogger("uvicorn.access").disabled = True

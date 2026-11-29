"""ASGI-middleware: request_id, access-лог і HTTP-метрики для кожного запиту.

Чистий ASGI (а не BaseHTTPMiddleware) — без зайвих задач і буферизації, не ламає стрімінг.
"""

import logging
import time
import uuid

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.observability import metrics
from app.observability.context import request_id_var, user_ref_var

log = logging.getLogger("flux.access")
HEADER = b"x-request-id"
MAX_INCOMING_ID = 64
UNMATCHED_ROUTE = "__unmatched__"  # 404 на довільні URL не створюють нових рядів у метриках
SLOW_REQUEST_SECONDS = 5.0


class RequestContextMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        incoming = dict(scope["headers"]).get(HEADER, b"").decode("latin-1")[:MAX_INCOMING_ID]
        rid = incoming or uuid.uuid4().hex[:12]
        request_id_var.set(rid)
        user_ref_var.set("-")
        started = time.perf_counter()
        status = 500

        async def send_with_id(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                headers = [(k, v) for k, v in message.get("headers", []) if k.lower() != HEADER]
                message["headers"] = [*headers, (HEADER, rid.encode("latin-1"))]
            await send(message)

        metrics.HTTP_IN_PROGRESS.inc()
        try:
            await self.app(scope, receive, send_with_id)
        finally:
            metrics.HTTP_IN_PROGRESS.dec()
            elapsed = time.perf_counter() - started
            route = _route_template(scope)
            method = scope["method"]
            metrics.HTTP_REQUESTS.labels(method, route, str(status)).inc()
            metrics.HTTP_LATENCY.labels(method, route).observe(elapsed)
            level = logging.WARNING if elapsed >= SLOW_REQUEST_SECONDS else logging.INFO
            log.log(
                level,
                "%s %s → %s (%d ms)",
                method,
                scope["path"],
                status,
                elapsed * 1000,
                extra={"method": method, "route": route, "status": status, "duration_ms": round(elapsed * 1000)},
            )


def _route_template(scope: Scope) -> str:
    route = scope.get("route")
    path = getattr(route, "path", None)
    return path if isinstance(path, str) else UNMATCHED_ROUTE

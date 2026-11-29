"""ASGI-middleware: request_id і лог кожного запиту.

Чистий ASGI (а не BaseHTTPMiddleware) — без зайвих задач і буферизації, не ламає стрімінг.
"""

import logging
import time
import uuid

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.logging import request_id_var

log = logging.getLogger("flux.access")
HEADER = b"x-request-id"
MAX_INCOMING_ID = 64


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
        started = time.perf_counter()
        status = 500

        async def send_with_id(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                headers = [(k, v) for k, v in message.get("headers", []) if k.lower() != HEADER]
                message["headers"] = [*headers, (HEADER, rid.encode("latin-1"))]
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            log.info(
                "%s %s → %s (%d ms)", scope["method"], scope["path"], status, (time.perf_counter() - started) * 1000
            )

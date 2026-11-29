"""Заголовки безпеки для кожної відповіді API (OWASP A02 — Security Misconfiguration)."""

from starlette.types import ASGIApp, Message, Receive, Scope, Send

# Swagger UI підвантажує скрипти з CDN — для нього жорсткий CSP не ставимо.
DOCS_PATHS = ("/docs", "/redoc", "/openapi.json")
BASE_HEADERS = {
    b"x-content-type-options": b"nosniff",
    b"x-frame-options": b"DENY",
    b"referrer-policy": b"no-referrer",
    b"cross-origin-opener-policy": b"same-origin",
    b"cross-origin-resource-policy": b"same-site",
    b"permissions-policy": b"camera=(), microphone=(), geolocation=()",
}
API_ONLY_HEADERS = {
    b"content-security-policy": b"default-src 'none'; frame-ancestors 'none'",
    b"cache-control": b"no-store",  # відповіді з особистими даними не кешуються проміжними проксі
}
HSTS = (b"strict-transport-security", b"max-age=31536000; includeSubDomains")


class SecurityHeadersMiddleware:
    def __init__(self, app: ASGIApp, *, hsts: bool = False) -> None:
        self.app = app
        self.hsts = hsts

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        extra = dict(BASE_HEADERS)
        if not scope["path"].startswith(DOCS_PATHS):
            extra.update(API_ONLY_HEADERS)
        if self.hsts:
            extra[HSTS[0]] = HSTS[1]

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                existing = {k.lower() for k, _ in message.get("headers", [])}
                message["headers"] = [
                    *message.get("headers", []),
                    *((k, v) for k, v in extra.items() if k not in existing),
                ]
            await send(message)

        await self.app(scope, receive, send_with_headers)

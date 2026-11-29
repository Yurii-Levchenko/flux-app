"""Єдиний формат помилок для всіх відповідей API.

    {"detail": "<текст для людини>", "code": "<машинний код>", "request_id": "<id для логів>"}

`detail` лишився як у FastAPI (зворотна сумісність із застосунком); для 422 це список полів.
Помилки класифікуються: очікувані (4xx) — WARNING без стектрейсу; збої (5xx) — ERROR зі стектрейсом
→ лог, метрика, сповіщення в Telegram. Внутрішні деталі клієнту не віддаємо ніколи.
"""

import logging
from collections.abc import Awaitable, Callable
from typing import Any, cast

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DBAPIError, IntegrityError, OperationalError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.errors import AppError, AuthenticationError, UpstreamError, code_for_status
from app.observability import metrics
from app.observability.context import request_id_var

log = logging.getLogger("flux.errors")
Handler = Callable[[Request, Exception], Awaitable[JSONResponse]]
SERVER_ERROR = 500


def error_response(status: int, detail: Any, code: str, headers: dict[str, str] | None = None) -> JSONResponse:
    rid = request_id_var.get()
    metrics.ERRORS.labels(code, str(status)).inc()
    return JSONResponse(
        status_code=status,
        content={"detail": detail, "code": code, "request_id": rid},
        headers={**(headers or {}), "X-Request-ID": rid},
    )


async def app_error(_: Request, exc: AppError) -> JSONResponse:
    if isinstance(exc, AuthenticationError):
        metrics.AUTH_FAILURES.labels(metrics.auth_reason_label(exc.reason)).inc()
    if isinstance(exc, UpstreamError):
        metrics.UPSTREAM_ERRORS.labels(_upstream_service(exc)).inc()
    level = logging.ERROR if exc.status_code >= SERVER_ERROR else logging.WARNING
    if exc.status_code >= SERVER_ERROR or exc.status_code == 429:  # noqa: PLR2004
        log.log(level, "%s (%s): %s", exc.code, exc.status_code, exc.message)
    return error_response(exc.status_code, exc.message, exc.code or code_for_status(exc.status_code), exc.headers)


async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    # Без поля `input`: не повертаємо (і не логуємо) те, що надіслав клієнт.
    errors = [{"loc": e.get("loc"), "msg": e.get("msg"), "type": e.get("type")} for e in exc.errors()]
    return error_response(422, errors, "validation_error")


async def http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
    detail = exc.detail if isinstance(exc.detail, str) else "Помилка запиту"
    if exc.status_code == 404:  # noqa: PLR2004
        detail = "Не знайдено"
    return error_response(exc.status_code, detail, code_for_status(exc.status_code), dict(exc.headers or {}))


async def integrity_error(_: Request, exc: Exception) -> JSONResponse:
    log.warning("integrity conflict: %s", type(getattr(exc, "orig", exc)).__name__)
    return error_response(409, "Конфлікт даних, онови сторінку і спробуй ще", "conflict")


async def database_unavailable(_: Request, exc: Exception) -> JSONResponse:
    log.error("database unavailable: %s", type(exc).__name__, exc_info=exc)
    return error_response(
        503, "База даних тимчасово недоступна, спробуй за хвилину", "database_unavailable", {"Retry-After": "30"}
    )


async def unhandled(request: Request, exc: Exception) -> JSONResponse:
    log.error("unhandled error on %s %s", request.method, request.url.path, exc_info=exc)
    return error_response(500, "Внутрішня помилка сервера", "internal_error")


def _upstream_service(exc: UpstreamError) -> str:
    text = exc.message.lower()
    if "каталог" in text:
        return "tcgdex"
    if "розпізнавання" in text:
        return "claude"
    return "other"


def register_error_handlers(app: FastAPI) -> None:
    # Starlette типізує обробник як (Request, Exception); наші приймають точніший тип — безпечно,
    # бо Starlette викликає обробник лише для зареєстрованого класу винятку.
    app.add_exception_handler(AppError, cast("Handler", app_error))
    app.add_exception_handler(RequestValidationError, cast("Handler", validation_error))
    app.add_exception_handler(StarletteHTTPException, cast("Handler", http_error))
    app.add_exception_handler(IntegrityError, integrity_error)
    # OperationalError / DBAPIError — з'єднання з БД, таймаути, перевантаження: тимчасово, можна повторити.
    app.add_exception_handler(OperationalError, database_unavailable)
    app.add_exception_handler(DBAPIError, database_unavailable)
    app.add_exception_handler(Exception, unhandled)

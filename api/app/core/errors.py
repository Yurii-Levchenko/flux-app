"""Помилки застосунку. Сервіси кидають їх, а обробники в `core/error_handlers.py` перетворюють на HTTP-відповідь.

Кожна помилка має:
- `message` — текст для користувача (українською), іде в поле `detail`;
- `code` — стабільний машинний код для застосунку (`free_scan_limit` → показати пейвол);
- `status_code` — HTTP-код.
"""

STATUS_CODES: dict[int, str] = {
    400: "bad_request",
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    413: "payload_too_large",
    415: "unsupported_media_type",
    422: "unprocessable",
    429: "rate_limited",
    500: "internal_error",
    502: "upstream_error",
    503: "service_unavailable",
}


def code_for_status(status: int) -> str:
    return STATUS_CODES.get(status, "error")


class AppError(Exception):
    """Базова помилка з повідомленням для користувача, машинним кодом і HTTP-статусом."""

    status_code = 400
    code: str | None = None

    def __init__(
        self,
        message: str,
        status_code: int | None = None,
        headers: dict[str, str] | None = None,
        code: str | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.headers = headers or {}
        if status_code is not None:
            self.status_code = status_code
        if code is not None:
            self.code = code
        if self.code is None:
            self.code = code_for_status(self.status_code)

    @property
    def retryable(self) -> bool:
        """Чи має сенс клієнту повторити запит пізніше."""
        return self.status_code in (429, 502, 503)


class AuthenticationError(AppError):
    """Немає токена або він недійсний. Причину пишемо в лог, а клієнту — загальне повідомлення."""

    status_code = 401

    def __init__(self, reason: str = "token invalid") -> None:
        super().__init__("Потрібна автентифікація", headers={"WWW-Authenticate": "Bearer"})
        self.reason = reason


class ServiceUnavailableError(AppError):
    status_code = 503


class BadRequestError(AppError):
    status_code = 400


class ForbiddenError(AppError):
    status_code = 403


class NotFoundError(AppError):
    status_code = 404


class ConflictError(AppError):
    status_code = 409


class PayloadTooLargeError(AppError):
    status_code = 413


class UnsupportedMediaError(AppError):
    status_code = 415


class UnprocessableError(AppError):
    status_code = 422


class LimitExceededError(AppError):
    status_code = 429


class UpstreamError(AppError):
    """Зовнішній сервіс (каталог, ціни, Claude) недоступний або відповів помилкою."""

    status_code = 502

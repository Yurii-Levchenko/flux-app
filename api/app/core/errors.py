"""Помилки застосунку. Сервіси кидають їх, а один обробник у main.py перетворює на HTTP-відповідь.

Роути не ловлять винятки самі: так поведінка однакова в усіх ендпоінтах, а новий ендпоінт
не може «забути» обробити помилку.
"""


class AppError(Exception):
    """Базова помилка з повідомленням для користувача (українською) і HTTP-кодом."""

    status_code = 400

    def __init__(self, message: str, status_code: int | None = None, headers: dict[str, str] | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.headers = headers or {}
        if status_code is not None:
            self.status_code = status_code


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


class NotFoundError(AppError):
    status_code = 404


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

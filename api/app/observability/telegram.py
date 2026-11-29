"""Сповіщення в Telegram про помилки (рівень ERROR): 500, недоступна БД, збій JWKS.

Без зовнішніх сервісів моніторингу: бот + чат команди. Надсилання — у фоновому потоці (запити не чекають),
однакові помилки — не частіше разу на `dedupe_seconds`, загалом — не більше `max_per_minute`.
"""

import contextlib
import logging
import queue
import threading
import time
from collections.abc import Callable

import httpx

SendFn = Callable[[str], None]
TELEGRAM_API = "https://api.telegram.org"
MAX_MESSAGE = 3500  # ліміт Telegram — 4096 символів


class TelegramAlertHandler(logging.Handler):
    def __init__(
        self,
        *,
        send: SendFn,
        environment: str,
        dedupe_seconds: float = 600,
        max_per_minute: int = 10,
        clock: Callable[[], float] = time.monotonic,
        background: bool = True,
    ) -> None:
        super().__init__(level=logging.ERROR)
        self._send = send
        self._env = environment
        self._dedupe = dedupe_seconds
        self._max_per_minute = max_per_minute
        self._clock = clock
        self._last_sent: dict[str, float] = {}
        self._minute: list[float] = []
        self._lock = threading.Lock()
        self._queue: queue.Queue[str] | None = None
        if background:
            self._queue = queue.Queue(maxsize=100)
            threading.Thread(target=self._worker, name="telegram-alerts", daemon=True).start()

    def emit(self, record: logging.LogRecord) -> None:
        if record.levelno < self.level:  # handle() рівень не перевіряє — лише Logger
            return
        try:
            if not self._should_send(f"{record.name}:{record.getMessage()[:200]}"):
                return
            text = self.render(record)
            if self._queue is None:
                self._send(text)
            else:
                self._queue.put_nowait(text)
        except queue.Full:
            pass  # під час шторму помилок втрачаємо сповіщення, а не пам'ять
        except Exception:
            self.handleError(record)

    def render(self, record: logging.LogRecord) -> str:
        lines = [
            f"🚨 flux-api [{self._env}] {record.levelname}",
            f"{record.name}: {record.getMessage()}",
            f"request_id: {getattr(record, 'request_id', '-')}",
        ]
        trace_id = getattr(record, "trace_id", "-")
        if trace_id != "-":
            lines.append(f"trace_id: {trace_id}")
        if record.exc_info and record.exc_info[0]:
            lines.append(f"exception: {record.exc_info[0].__name__}: {record.exc_info[1]}")
        return "\n".join(lines)[:MAX_MESSAGE]

    def _should_send(self, key: str) -> bool:
        now = self._clock()
        with self._lock:
            if now - self._last_sent.get(key, float("-inf")) < self._dedupe:
                return False
            self._minute = [t for t in self._minute if now - t < 60]  # noqa: PLR2004
            if len(self._minute) >= self._max_per_minute:
                return False
            self._last_sent[key] = now
            self._minute.append(now)
            return True

    def _worker(self) -> None:  # pragma: no cover — фоновий потік; логіку перевіряють тести з background=False
        if self._queue is None:
            return
        while True:
            text = self._queue.get()
            with contextlib.suppress(Exception):  # недоставлене сповіщення не має вбити потік
                self._send(text)


def telegram_sender(
    bot_token: str, chat_id: str, timeout: float = 5.0, transport: httpx.BaseTransport | None = None
) -> SendFn:
    """Синхронний відправник для фонового потоку."""
    client = httpx.Client(base_url=TELEGRAM_API, timeout=timeout, transport=transport)

    def send(text: str) -> None:
        client.post(f"/bot{bot_token}/sendMessage", json={"chat_id": chat_id, "text": text}).raise_for_status()

    return send

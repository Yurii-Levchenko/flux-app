"""Логи (JSON/текст), сповіщення Telegram, трейсинг, мітки метрик, звіт активності."""

import asyncio
import json
import logging
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from fastapi.testclient import TestClient
from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from sqlalchemy.ext.asyncio import AsyncSession

from app.container import build_container
from app.core.config import Settings
from app.db.models import ActivityEvent
from app.main import _alert_handlers, create_app
from app.observability import metrics
from app.observability.context import request_id_var, user_ref, user_ref_var
from app.observability.logging import ContextFilter, JsonFormatter
from app.observability.telegram import TelegramAlertHandler, telegram_sender
from app.observability.tracing import _parse_headers
from app.repositories.activity import ActivityRepository, EventStat
from app.scripts import activity as activity_script
from app.services.activity import Event, NullTracker


def record(msg: str = "boom", level: int = logging.ERROR, **extra: object) -> logging.LogRecord:
    rec = logging.LogRecord("flux.test", level, __file__, 1, msg, None, None)
    for k, v in extra.items():
        setattr(rec, k, v)
    return rec


class TestLogging:
    def test_json_log_has_context_and_extras(self) -> None:
        request_id_var.set("req-42")
        user_ref_var.set(user_ref("user-0001"))
        rec = record("GET /x → 200", level=logging.INFO, route="/x", status=200)
        ContextFilter().filter(rec)
        out = json.loads(JsonFormatter().format(rec))
        assert out["msg"] == "GET /x → 200"
        assert out["request_id"] == "req-42"
        assert out["user"] == user_ref("user-0001")
        assert out["user"] != "user-0001"  # псевдонім, не сам ID
        assert (out["route"], out["status"]) == ("/x", 200)
        assert "trace_id" not in out  # трейсинг вимкнено — поля немає

    def test_json_log_with_exception(self) -> None:
        try:
            raise ValueError("bad")
        except ValueError:
            import sys

            rec = logging.LogRecord("x", logging.ERROR, __file__, 1, "failed", None, sys.exc_info())
        out = json.loads(JsonFormatter().format(rec))
        assert out["exc_type"] == "ValueError"
        assert "ValueError: bad" in out["exc"]

    def test_user_ref_is_stable(self) -> None:
        assert user_ref("a-user-001") == user_ref("a-user-001")
        assert len(user_ref("a-user-001")) == 12


class TestTelegram:
    def handler(self, sent: list[str], clock: list[float]) -> TelegramAlertHandler:
        return TelegramAlertHandler(
            send=sent.append,
            environment="production",
            dedupe_seconds=600,
            max_per_minute=3,
            clock=lambda: clock[0],
            background=False,
        )

    def test_render_and_send(self) -> None:
        sent: list[str] = []
        h = self.handler(sent, [0.0])
        h.handle(record("database unavailable", request_id="rid-1", trace_id="abc"))
        assert len(sent) == 1
        assert "flux-api [production] ERROR" in sent[0]
        assert "rid-1" in sent[0]
        assert "trace_id: abc" in sent[0]

    def test_ignores_below_error(self) -> None:
        sent: list[str] = []
        self.handler(sent, [0.0]).handle(record("just info", level=logging.WARNING))
        assert sent == []

    def test_dedupe_and_rate_limit(self) -> None:
        sent: list[str] = []
        clock = [0.0]
        h = self.handler(sent, clock)
        for _ in range(5):
            h.handle(record("same error"))
        assert len(sent) == 1
        for i in range(10):
            h.handle(record(f"error {i}"))
        assert len(sent) == 3  # не більше 3 на хвилину
        clock[0] = 700
        h.handle(record("same error"))
        assert len(sent) == 4

    def test_exception_in_message(self) -> None:
        sent: list[str] = []
        try:
            raise RuntimeError("disk full")
        except RuntimeError:
            import sys

            rec = logging.LogRecord("x", logging.ERROR, __file__, 1, "crash", None, sys.exc_info())
        self.handler(sent, [0.0]).handle(rec)
        assert "RuntimeError: disk full" in sent[0]

    def test_sender_calls_bot_api(self) -> None:
        calls: list[httpx.Request] = []

        def handle(request: httpx.Request) -> httpx.Response:
            calls.append(request)
            return httpx.Response(200, json={"ok": True})

        telegram_sender("123:ABC", "-100500", transport=httpx.MockTransport(handle))("hello")
        assert calls[0].url.path == "/bot123:ABC/sendMessage"
        assert json.loads(calls[0].content) == {"chat_id": "-100500", "text": "hello"}

    def test_enabled_only_with_token_and_chat(self) -> None:
        assert _alert_handlers(Settings(auth_mode="dev")) == []
        handlers = _alert_handlers(Settings(auth_mode="dev", telegram_bot_token="t", telegram_chat_id="1"))
        assert isinstance(handlers[0], TelegramAlertHandler)


class TestTracing:
    def test_spans_for_request_db_and_scan(self) -> None:
        exporter = InMemorySpanExporter()
        cfg = Settings(auth_mode="dev", mock_mode=True)
        app = create_app(cfg, container_factory=build_container, span_exporter=exporter)
        try:
            with TestClient(app) as c:
                r = c.post(
                    "/scan",
                    files={"image": ("c.jpg", b"\xff\xd8\xff\xe0" + bytes(8), "image/jpeg")},
                    headers={"X-User-Id": "traced-device-01"},
                )
                assert r.status_code == 200
            app.state.container  # noqa: B018
        finally:
            SQLAlchemyInstrumentor().uninstrument()
            HTTPXClientInstrumentor().uninstrument()
        names = {s.name for s in exporter.get_finished_spans()}
        assert "scan.recognize" in names
        assert "scan.catalog" in names
        assert any(n.startswith("POST /scan") for n in names)
        assert any("SELECT" in n or "INSERT" in n or n == "connect" for n in names)

    def test_disabled_without_endpoint(self) -> None:
        from app.db.session import engine
        from app.observability.tracing import setup_tracing

        assert setup_tracing(create_app(Settings(auth_mode="dev")), engine, Settings(auth_mode="dev")) is None

    def test_parse_headers(self) -> None:
        assert _parse_headers("Authorization=Basic abc, X-Scope = 1,broken") == {
            "Authorization": "Basic abc",
            "X-Scope": "1",
        }
        assert _parse_headers(None) == {}


@pytest.mark.parametrize(
    ("reason", "label"),
    [
        ("token expired", "expired"),
        ("missing credentials", "missing"),
        ("algorithm not allowed: none", "algorithm"),
        ("role not allowed: anon", "role"),
        ("unknown kid", "kid"),
        ("token rejected: InvalidSignatureError", "invalid"),
    ],
)
def test_auth_reason_label(reason: str, label: str) -> None:
    assert metrics.auth_reason_label(reason) == label


@pytest.mark.anyio
async def test_null_tracker() -> None:
    tracker = NullTracker()
    tracker.track(Event.SCAN_COMPLETED, "u")
    await tracker.commit()


@pytest.mark.anyio
async def test_activity_repository(session: AsyncSession) -> None:
    now = datetime.now(UTC)
    session.add_all(
        [
            ActivityEvent(name="scan_completed", user_id=None, created_at=now),
            ActivityEvent(name="scan_completed", user_id=None, created_at=now - timedelta(days=30)),
        ]
    )
    await session.commit()
    repo = ActivityRepository(session)
    assert await repo.stats_since(now - timedelta(days=1)) == [EventStat("scan_completed", 1, 0)]
    assert await repo.active_users_since(now - timedelta(days=1)) == 0


def test_activity_report_format(capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    report = activity_script.ActivityReport(
        days=7,
        active_users=10,
        events=[
            EventStat("portfolio_item_added", 6, 3),
            EventStat("scan_completed", 40, 6),
            EventStat("user_signed_up", 4, 4),
        ],
    )
    lines = activity_script.format_report(report)
    assert "активних користувачів: 10, нових: 4" in lines[1]
    assert "конверсія зі скану 50%" in lines[3]
    empty = activity_script.format_report(activity_script.ActivityReport(1, 0, []))
    assert "—" in empty[3]
    assert empty[-1] == "    —"

    async def fake_load(days: int) -> activity_script.ActivityReport:
        return report

    monkeypatch.setattr(activity_script, "load", fake_load)
    activity_script.main(["--days", "7"])
    assert "Активність за 7 дн." in capsys.readouterr().out


def test_activity_load_reads_database() -> None:
    assert asyncio.run(activity_script.load(7)).days == 7


def test_upstream_service_labels_and_retryable() -> None:
    from app.core.error_handlers import _upstream_service
    from app.core.errors import NotFoundError, UpstreamError

    assert _upstream_service(UpstreamError("Каталог карток недоступний")) == "tcgdex"
    assert _upstream_service(UpstreamError("Помилка сервісу розпізнавання (500)")) == "claude"
    assert _upstream_service(UpstreamError("щось інше")) == "other"
    assert UpstreamError("x").retryable
    assert not NotFoundError("x").retryable


def test_upstream_error_counted(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.api import deps
    from app.core.errors import UpstreamError

    class Down:
        async def get_price(self, card_id: str) -> None:
            raise UpstreamError("Каталог карток недоступний, спробуй пізніше")

    client.app.dependency_overrides[deps.get_prices] = Down  # type: ignore[attr-defined]
    r = client.get("/price/base1-4")
    assert r.status_code == 502
    assert r.json()["code"] == "upstream_error"
    assert 'flux_upstream_errors_total{service="tcgdex"}' in client.get("/metrics").text


def test_background_queue_delivers() -> None:
    import threading

    delivered = threading.Event()
    sent: list[str] = []

    def send(text: str) -> None:
        sent.append(text)
        delivered.set()

    h = TelegramAlertHandler(send=send, environment="test")
    h.handle(record("queued error"))
    assert delivered.wait(5)
    assert "queued error" in sent[0]


def test_setup_logging_attaches_extra_handlers() -> None:
    from app.observability.logging import setup_logging

    sent: list[str] = []
    extra = TelegramAlertHandler(send=sent.append, environment="t", background=False)
    setup_logging("INFO", "json", [extra])
    logging.getLogger("flux.test").error("via root")
    assert sent
    assert "via root" in sent[0]
    setup_logging("INFO", "text")


def test_otlp_exporter_configured_from_settings() -> None:
    from app.db.session import engine
    from app.observability.tracing import setup_tracing

    cfg = Settings(
        auth_mode="dev", otel_exporter_otlp_endpoint="http://localhost:4318/v1/traces", otel_exporter_otlp_headers="a=b"
    )
    assert cfg.otel_headers_value == "a=b"
    try:
        provider = setup_tracing(create_app(Settings(auth_mode="dev")), engine, cfg)
        assert provider is not None
        provider.shutdown()
    finally:
        SQLAlchemyInstrumentor().uninstrument()
        HTTPXClientInstrumentor().uninstrument()


class TestTelegramTestAlert:
    def test_sent_on_startup_through_alert_handler(self, monkeypatch: pytest.MonkeyPatch) -> None:
        from app import main as main_module

        sent: list[str] = []
        handler = TelegramAlertHandler(send=sent.append, environment="production", background=False)
        monkeypatch.setattr(main_module, "_alert_handlers", lambda _cfg: [handler])
        cfg = Settings(auth_mode="dev", telegram_bot_token="t", telegram_chat_id="1", telegram_test_alert=True)
        try:
            with TestClient(create_app(cfg, container_factory=build_container)):
                pass
        finally:
            from app.observability.logging import setup_logging

            setup_logging("INFO", "text")
        assert len(sent) == 1
        assert "Тестовий алерт" in sent[0]
        assert "flux-api [production] ERROR" in sent[0]

    def test_warns_when_bot_not_configured(self, caplog: pytest.LogCaptureFixture) -> None:
        from app.main import _send_test_alert

        with caplog.at_level(logging.WARNING):
            _send_test_alert(Settings(auth_mode="dev", telegram_test_alert=True))
        assert [r.levelno for r in caplog.records] == [logging.WARNING]

    def test_off_by_default(self) -> None:
        assert Settings(auth_mode="dev").telegram_test_alert is False

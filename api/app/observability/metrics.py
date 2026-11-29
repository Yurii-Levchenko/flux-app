"""Метрики Prometheus (`GET /metrics`) — для Grafana: дашборди й алерти.

Мітки — лише з обмеженою кількістю значень (шаблон маршруту, а не URL; код помилки, а не текст),
інакше Prometheus «вибухає» за кількістю часових рядів.
"""

from prometheus_client import CONTENT_TYPE_LATEST, CollectorRegistry, Counter, Gauge, Histogram, generate_latest

REGISTRY = CollectorRegistry(auto_describe=True)

HTTP_REQUESTS = Counter("flux_http_requests_total", "HTTP-запити", ["method", "route", "status"], registry=REGISTRY)
HTTP_LATENCY = Histogram(
    "flux_http_request_duration_seconds",
    "Тривалість HTTP-запиту",
    ["method", "route"],
    buckets=(0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 20),
    registry=REGISTRY,
)
HTTP_IN_PROGRESS = Gauge("flux_http_requests_in_progress", "Запити в обробці", registry=REGISTRY)
ERRORS = Counter("flux_errors_total", "Відповіді з помилкою за кодом", ["code", "status"], registry=REGISTRY)

SCANS = Counter("flux_scans_total", "Скани за результатом", ["result", "mock"], registry=REGISTRY)
SCAN_DURATION = Histogram(
    "flux_scan_recognition_seconds",
    "Час розпізнавання картки",
    buckets=(0.5, 1, 2, 3, 5, 8, 13, 20, 30),
    registry=REGISTRY,
)
SCAN_TOKENS = Counter("flux_scan_tokens_total", "Токени моделі", ["direction"], registry=REGISTRY)
SCAN_COST = Counter("flux_scan_cost_usd_total", "Вартість сканів, USD", registry=REGISTRY)

AUTH_FAILURES = Counter("flux_auth_failures_total", "Невдалі автентифікації", ["reason"], registry=REGISTRY)
RATE_LIMITED = Counter("flux_rate_limited_total", "Спрацювання rate limit", ["bucket"], registry=REGISTRY)
UPSTREAM_ERRORS = Counter("flux_upstream_errors_total", "Помилки зовнішніх сервісів", ["service"], registry=REGISTRY)
CACHE = Counter("flux_cache_requests_total", "Звернення до кешу", ["cache", "result"], registry=REGISTRY)
ACTIVITY = Counter("flux_activity_events_total", "Продуктові події", ["event"], registry=REGISTRY)

AUTH_REASON_BUCKETS = ("expired", "missing", "malformed", "algorithm", "role", "kid", "subject", "dev user")


def auth_reason_label(reason: str) -> str:
    """Причина відмови → одна з небагатьох міток (повний текст — у лозі)."""
    lowered = reason.lower()
    return next((b.replace(" ", "_") for b in AUTH_REASON_BUCKETS if b in lowered), "invalid")


def render() -> tuple[bytes, str]:
    return generate_latest(REGISTRY), CONTENT_TYPE_LATEST

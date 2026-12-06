"""Сценарій скану: ліміт Free → розпізнавання → каталог → журнал (токени, вартість, тривалість)."""

import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime

from opentelemetry import trace

from app.core.errors import AppError, LimitExceededError
from app.db.models import ScanLog
from app.observability import metrics
from app.repositories.scans import ScanLogRepository, month_start
from app.schemas import CardReading, CatalogCandidate, ScanResponse
from app.services.activity import ActivityTracker, Event, NullTracker
from app.services.ports import CardCatalog, CardRecognizer, Recognition

log = logging.getLogger(__name__)
tracer = trace.get_tracer(__name__)

TOKENS_PER_PRICE_UNIT = 1_000_000  # ціни моделі задаються за 1M токенів
ERROR_TEXT_LIMIT = 300


@dataclass(frozen=True)
class ScanCostCalculator:
    """Вартість одного скану в USD за цінами моделі; None, якщо ціни не задані в налаштуваннях."""

    input_price_per_mtok: float | None
    output_price_per_mtok: float | None

    def cost(self, input_tokens: int, output_tokens: int) -> float | None:
        if self.input_price_per_mtok is None or self.output_price_per_mtok is None:
            return None
        total = input_tokens * self.input_price_per_mtok + output_tokens * self.output_price_per_mtok
        return round(total / TOKENS_PER_PRICE_UNIT, 6)


class ScanService:
    def __init__(
        self,
        *,
        recognizer: CardRecognizer,
        catalog: CardCatalog,
        logs: ScanLogRepository,
        costs: ScanCostCalculator,
        free_scans_per_month: int = 0,
        activity: ActivityTracker | None = None,
        clock: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self._activity = activity or NullTracker()
        self._recognizer = recognizer
        self._catalog = catalog
        self._logs = logs
        self._costs = costs
        self._limit = free_scans_per_month
        self._clock = clock

    @property
    def limit_enabled(self) -> bool:
        return self._limit > 0

    async def scans_left(self, user_id: str | None) -> int | None:
        if not self.limit_enabled or user_id is None:
            return None
        used = await self._logs.count_billable_since(user_id, month_start(self._clock()))
        return max(self._limit - used, 0)

    async def scan(self, user_id: str | None, image: bytes, media_type: str) -> ScanResponse:
        left = await self.scans_left(user_id)
        if left == 0:
            metrics.SCANS.labels("limited", "false").inc()
            self._activity.track(Event.SCAN_LIMIT_REACHED, user_id, {"limit": self._limit})
            await self._activity.commit()
            raise LimitExceededError(
                f"Безкоштовні скани на цей місяць закінчилися ({self._limit}). Оформи PRO.", code="free_scan_limit"
            )

        started = time.perf_counter()
        try:
            with tracer.start_as_current_span("scan.recognize"):
                recognition = await self._recognizer.recognize(image, media_type)
        except AppError as e:
            metrics.SCANS.labels("failed", "false").inc()
            self._activity.track(Event.SCAN_FAILED, user_id, {"code": e.code})
            await self._logs.add(ScanLog(user_id=user_id, success=False, error=e.message[:ERROR_TEXT_LIMIT]))
            raise
        recognition_seconds = time.perf_counter() - started

        try:
            with tracer.start_as_current_span("scan.catalog"):
                candidates = await self._catalog.find_candidates(recognition.reading)
        except AppError:
            log.warning("Каталог недоступний, повертаємо скан без кандидатів", exc_info=True)
            candidates = []

        entry = self._build_log(user_id, recognition, candidates, _elapsed_ms(started))
        self._record_success(user_id, recognition, entry, candidates, recognition_seconds)
        await self._logs.add(entry)  # один commit: журнал скану + подія активності
        r = recognition.reading
        # Що прочитала модель і що знайшов каталог — щоб розбирати «не ті картки» за логом Render.
        log.info(
            "scan: category=%s name=%r set=%r number=%r year=%s conf=%.2f → %d candidates %s; mock=%s, %s ms, cost=%s",
            r.category,
            r.name,
            r.set_name,
            r.number,
            r.year,
            r.confidence,
            len(candidates),
            [f"{c.name} | {c.set_name} | #{c.number}" for c in candidates[:3]],
            recognition.mock,
            entry.duration_ms,
            entry.cost_usd,
        )

        # Тестовий скан не зменшує ліміт.
        if left is not None and not recognition.mock:
            left -= 1
        return ScanResponse(reading=recognition.reading, candidates=candidates, mock=recognition.mock, scans_left=left)

    def _record_success(
        self,
        user_id: str | None,
        rec: Recognition,
        entry: ScanLog,
        candidates: list[CatalogCandidate],
        recognition_seconds: float,
    ) -> None:
        mock = str(rec.mock).lower()
        metrics.SCANS.labels("success", mock).inc()
        if not rec.mock:
            metrics.SCAN_DURATION.observe(recognition_seconds)
            metrics.SCAN_TOKENS.labels("input").inc(rec.input_tokens)
            metrics.SCAN_TOKENS.labels("output").inc(rec.output_tokens)
            if entry.cost_usd:
                metrics.SCAN_COST.inc(entry.cost_usd)
        self._activity.track(
            Event.SCAN_COMPLETED,
            user_id,
            {"mock": rec.mock, "category": rec.reading.category, "matched": bool(candidates)},
        )

    def _build_log(
        self, user_id: str | None, rec: Recognition, candidates: list[CatalogCandidate], duration_ms: int
    ) -> ScanLog:
        reading: CardReading = rec.reading
        return ScanLog(
            user_id=user_id,
            mock=rec.mock,
            success=True,
            category=reading.category,
            name=reading.name[:200],
            set_name=reading.set_name,
            number=reading.number,
            confidence=reading.confidence,
            top_candidate_id=candidates[0].id if candidates else None,
            model=rec.model,
            input_tokens=rec.input_tokens,
            output_tokens=rec.output_tokens,
            cost_usd=None if rec.mock else self._costs.cost(rec.input_tokens, rec.output_tokens),
            duration_ms=duration_ms,
        )


def _elapsed_ms(started: float) -> int:
    return int((time.perf_counter() - started) * 1000)

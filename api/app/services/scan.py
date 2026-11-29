"""Сценарій скану: ліміт Free → розпізнавання → каталог → журнал (токени, вартість, тривалість)."""

import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime

from app.core.errors import AppError, LimitExceededError
from app.db.models import ScanLog
from app.repositories.scans import ScanLogRepository, month_start
from app.schemas import CardReading, CatalogCandidate, ScanResponse
from app.services.ports import CardCatalog, CardRecognizer, Recognition

log = logging.getLogger(__name__)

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
        clock: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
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
            raise LimitExceededError(f"Безкоштовні скани на цей місяць закінчилися ({self._limit}). Оформи PRO.")

        started = time.perf_counter()
        try:
            recognition = await self._recognizer.recognize(image, media_type)
        except AppError as e:
            await self._logs.add(ScanLog(user_id=user_id, success=False, error=e.message[:ERROR_TEXT_LIMIT]))
            raise

        try:
            candidates = await self._catalog.find_candidates(recognition.reading)
        except AppError:
            log.warning("Каталог недоступний, повертаємо скан без кандидатів", exc_info=True)
            candidates = []

        entry = self._build_log(user_id, recognition, candidates, _elapsed_ms(started))
        await self._logs.add(entry)
        log.info(
            "scan: %s, mock=%s, %s ms, cost=%s",
            recognition.reading.name,
            recognition.mock,
            entry.duration_ms,
            entry.cost_usd,
        )

        # Тестовий скан не зменшує ліміт.
        if left is not None and not recognition.mock:
            left -= 1
        return ScanResponse(reading=recognition.reading, candidates=candidates, mock=recognition.mock, scans_left=left)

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

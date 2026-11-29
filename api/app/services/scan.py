"""Сценарій скану: ліміт Free → Claude → каталог → журнал (токени, вартість, тривалість)."""

import logging
import time

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models import ScanLog
from app.repositories import scans as scans_repo
from app.schemas import CardReading, CatalogCandidate, ScanResponse
from app.services import catalog, scanner

log = logging.getLogger(__name__)

MOCK_READING = CardReading(
    category="pokemon",
    name="Charizard",
    set_name="Base Set",
    number="4/102",
    language="en",
    year=1999,
    variant="holo",
    confidence=0.93,
)
MOCK_CANDIDATES = [
    CatalogCandidate(
        id="base1-4",
        name="Charizard",
        number="4",
        set_name="Base Set",
        image="https://assets.tcgdex.net/en/base/base1/4/high.webp",
    )
]


class ScanLimitExceeded(Exception):
    pass


def scan_cost(input_tokens: int, output_tokens: int) -> float | None:
    """Вартість одного скану в USD за цінами з налаштувань; None, якщо ціни не задані."""
    pin, pout = settings.claude_input_price_per_mtok, settings.claude_output_price_per_mtok
    if pin is None or pout is None:
        return None
    return round((input_tokens * pin + output_tokens * pout) / 1_000_000, 6)


async def scans_left(session: AsyncSession, user_id: str | None) -> int | None:
    limit = settings.free_scans_per_month
    if not limit or not user_id:
        return None
    used = await scans_repo.count_billable_since(session, user_id, scans_repo.month_start())
    return max(limit - used, 0)


async def run_scan(session: AsyncSession, user_id: str | None, image: bytes, media_type: str) -> ScanResponse:
    if settings.scan_is_mock:
        await scans_repo.add(session, _log(user_id, MOCK_READING, MOCK_CANDIDATES, mock=True))
        return ScanResponse(
            reading=MOCK_READING, candidates=MOCK_CANDIDATES, mock=True, scans_left=await scans_left(session, user_id)
        )

    left = await scans_left(session, user_id)
    if left == 0:
        raise ScanLimitExceeded()

    started = time.perf_counter()
    try:
        result = await scanner.read_card(image, media_type)
    except scanner.ScanError as e:
        await scans_repo.add(
            session,
            ScanLog(
                user_id=user_id,
                success=False,
                error=str(e)[:300],
                model=settings.claude_model,
                duration_ms=_ms(started),
            ),
        )
        raise

    try:
        candidates = await catalog.find_candidates(result.reading)
    except httpx.HTTPError:
        log.warning("Каталог недоступний, повертаємо скан без кандидатів")
        candidates = []

    entry = _log(user_id, result.reading, candidates, mock=False)
    entry.model = result.model
    entry.input_tokens = result.input_tokens
    entry.output_tokens = result.output_tokens
    entry.cost_usd = scan_cost(result.input_tokens, result.output_tokens)
    entry.duration_ms = _ms(started)
    await scans_repo.add(session, entry)
    log.info("scan ok: %s, %s ms, cost=%s", result.reading.name, entry.duration_ms, entry.cost_usd)

    return ScanResponse(
        reading=result.reading,
        candidates=candidates,
        scans_left=None if left is None else left - 1,
    )


def _log(user_id: str | None, r: CardReading, candidates: list[CatalogCandidate], mock: bool) -> ScanLog:
    return ScanLog(
        user_id=user_id,
        mock=mock,
        success=True,
        category=r.category,
        name=r.name[:200],
        set_name=r.set_name,
        number=r.number,
        confidence=r.confidence,
        top_candidate_id=candidates[0].id if candidates else None,
    )


def _ms(started: float) -> int:
    return int((time.perf_counter() - started) * 1000)

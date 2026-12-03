"""Пошук кандидатів у каталозі за тим, що прочитала модель. Pokémon — TCGdex; спорт — поки немає.

Спершу шукаємо в сеті, який прочитала модель: пошук лише за назвою дає сотні карток (Pikachu — 150+),
і потрібна могла не потрапити в перші результати. Сет не знайшли або в ньому немає такої назви —
шукаємо за назвою й номером по всьому каталогу і ранжуємо за схожістю назви сету.
"""

import asyncio
import logging
import re
import time

from app.core.errors import UpstreamError
from app.integrations.tcgdex import Card, TcgdexClient
from app.schemas import CardReading, CatalogCandidate
from app.services.pricing import card_image

# Скільки сирих результатів беремо з пошуку на один кандидат у відповіді (з запасом для ранжування).
SEARCH_OVERFETCH = 3
# Скільки карток одночасно догружаємо, щоб дізнатися назву сету (ввічливо до TCGdex).
DETAILS_CONCURRENCY = 5
# Скільки карток сету показуємо, якщо номер не прочитався: у 30th Celebration, наприклад, 34 різні Pikachu.
SET_CANDIDATES = 40
# Список сетів змінюється раз на кілька тижнів — тримаємо в пам'яті.
SETS_TTL_SECONDS = 6 * 3600
# Коротша прочитана назва сету — шум, а не сет.
MIN_SET_NAME = 3

log = logging.getLogger(__name__)


class TcgdexCatalog:
    def __init__(self, tcgdex: TcgdexClient) -> None:
        self._tcgdex = tcgdex
        self._sets: list[Card] = []
        self._sets_loaded_at: float | None = None

    async def find_candidates(self, reading: CardReading, limit: int = 5) -> list[CatalogCandidate]:
        if reading.category != "pokemon" or not reading.name:
            return []

        local_id = local_number(reading.number)
        if reading.set_name:
            in_set = await self._from_set(reading.name, reading.set_name, local_id)
            if in_set:
                return in_set

        items = await self._tcgdex.search(reading.name, local_id)
        if not items and local_id:
            # Номер міг бути прочитаний неточно — шукаємо лише за назвою.
            items = await self._tcgdex.search(reading.name)

        candidates = [
            CatalogCandidate(id=i["id"], name=i["name"], number=i.get("localId"), image=card_image(i))
            for i in items[: limit * SEARCH_OVERFETCH]
        ]
        if reading.set_name:
            await self._attach_set_names(candidates[: limit * 2])
            candidates.sort(key=lambda c: set_match_rank(c.set_name, reading.set_name))
        return candidates[:limit]

    async def _from_set(self, name: str, set_name: str, local_id: str | None) -> list[CatalogCandidate]:
        """Картки з такою назвою в прочитаному сеті: спершу з тим самим номером, далі за номером."""
        try:
            set_ids = match_sets(await self._all_sets(), set_name)
            for set_id in set_ids[:2]:
                data = await self._tcgdex.get_set(set_id)
                if not data:
                    continue
                wanted = normalize(name)
                cards = [
                    c for c in data.get("cards") or [] if isinstance(c, dict) and wanted in normalize(c.get("name"))
                ]
                if not cards:
                    continue
                cards.sort(
                    key=lambda c: (
                        not same_number(c.get("localId"), local_id),
                        normalize(c.get("name")) != wanted,
                        number_key(c.get("localId")),
                    )
                )
                return [
                    CatalogCandidate(
                        id=c["id"],
                        name=c["name"],
                        number=c.get("localId"),
                        set_name=data.get("name"),
                        image=card_image(c),
                    )
                    for c in cards[:SET_CANDIDATES]
                ]
        except UpstreamError:
            log.warning("Сети TCGdex недоступні, шукаємо лише за назвою", exc_info=True)
        return []

    async def _all_sets(self) -> list[Card]:
        now = time.monotonic()
        if self._sets_loaded_at is None or now - self._sets_loaded_at > SETS_TTL_SECONDS:
            self._sets = await self._tcgdex.list_sets()
            self._sets_loaded_at = now
        return self._sets

    async def _attach_set_names(self, candidates: list[CatalogCandidate]) -> None:
        semaphore = asyncio.Semaphore(DETAILS_CONCURRENCY)

        async def attach(c: CatalogCandidate) -> None:
            async with semaphore:
                card = await self._tcgdex.get_card(c.id)
            c.set_name = (card.get("set") or {}).get("name") if card else None

        await asyncio.gather(*(attach(c) for c in candidates))


def local_number(number: str | None) -> str | None:
    """'4/102' → '4', '025' → '025', '' → None."""
    if not number:
        return None
    return number.split("/")[0].strip() or None


def set_match_rank(got: str | None, wanted: str | None) -> int:
    """0 — точний збіг назви сету, 1 — часткове входження, 2 — немає збігу."""
    g = (got or "").strip().lower()
    w = (wanted or "").strip().lower()
    if not g or not w:
        return 2
    if g == w:
        return 0
    return 1 if w in g else 2


def normalize(text: object) -> str:
    """'Pokémon GO!' → 'pokémon go': регістр, розділові знаки й зайві пробіли не важать."""
    return " ".join(re.sub(r"[^\w\s]", " ", str(text or "").lower()).split())


def match_sets(sets: list[Card], set_name: str) -> list[str]:
    """ID сетів, схожих на прочитану назву: точний збіг назви чи ID → назва починається так само → входження."""
    wanted = normalize(set_name)
    if len(wanted) < MIN_SET_NAME:
        return []
    ranked: list[tuple[int, str]] = []
    for s in sets:
        got = normalize(s.get("name"))
        if not got or "id" not in s:
            continue
        if wanted in (got, normalize(s["id"])):
            rank = 0
        elif got.startswith(wanted) or wanted.startswith(got):
            rank = 1
        elif wanted in got:
            rank = 2
        else:
            continue
        ranked.append((rank, s["id"]))
    return [set_id for _, set_id in sorted(ranked, key=lambda r: r[0])]


def same_number(got: object, wanted: str | None) -> bool:
    """'037' і '37' — той самий номер; 'TG05' порівнюємо як текст."""
    if not wanted or got is None:
        return False
    g, w = str(got).strip().lower(), wanted.strip().lower()
    if g.isdigit() and w.isdigit():
        return int(g) == int(w)
    return g == w


def number_key(local_id: object) -> tuple[int, str]:
    """Сортування за номером у сеті: спершу числові (023 < 149), потім з літерами."""
    text = str(local_id or "")
    return (int(text), "") if text.isdigit() else (10**9, text)

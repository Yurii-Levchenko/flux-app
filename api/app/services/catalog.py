"""Пошук кандидатів у каталозі за тим, що прочитала модель. Pokémon — TCGdex; спорт — поки немає.

Спершу шукаємо в сеті, який прочитала модель: пошук лише за назвою дає сотні карток (Pikachu — 150+),
і потрібна могла не потрапити в перші результати. Сет не знайшли або в ньому немає такої назви —
шукаємо по всьому каталогу за назвою й номером, далі за назвою й HP (його видно навіть на обрізаному фото),
далі лише за назвою; новіші сети — вище (свіжі картки сканують частіше).

Японську картку (мова 'ja' або японські літери в назві) шукаємо в японському каталозі TCGdex: спершу за кодом
сету з картки (SV3, SV9 — це ID японських сетів), далі так само за назвою. Не знайшли — англійська картка
за англійською назвою від моделі, щоб людина не лишилась без результату.
"""

import logging
import re
import time
from typing import Literal

from app.core.errors import UpstreamError
from app.integrations.tcgdex import Card, TcgdexClient
from app.schemas import CardReading, CatalogCandidate
from app.services.card_art import SameArtImages
from app.services.pricing import card_image

# Номер не прочитався — показуємо більше варіантів, щоб людина вибрала за картинкою.
UNSURE_CANDIDATES = 15
# Скільки карток сету показуємо, якщо номер не прочитався: у 30th Celebration, наприклад, 34 різні Pikachu.
SET_CANDIDATES = 40
# Список сетів змінюється раз на кілька тижнів — тримаємо в пам'яті.
SETS_TTL_SECONDS = 6 * 3600
# Коротша прочитана назва сету — шум, а не сет.
MIN_SET_NAME = 3

log = logging.getLogger(__name__)

Lang = Literal["en", "ja"]
# Хірагана, катакана (з подовжувачем ー) і кандзі.
JAPANESE = re.compile(r"[\u3040-\u30ff\u4e00-\u9fff]")


class TcgdexCatalog:
    def __init__(
        self,
        tcgdex: TcgdexClient,
        *,
        lang: Lang = "en",
        japanese: "TcgdexCatalog | None" = None,
        same_art: SameArtImages | None = None,
    ) -> None:
        self._tcgdex = tcgdex
        self._lang: Lang = lang
        self._japanese = japanese
        self._same_art = same_art
        self._sets: list[Card] = []
        self._sets_loaded_at: float | None = None

    async def find_candidates(self, reading: CardReading, limit: int = 5) -> list[CatalogCandidate]:
        if reading.category != "pokemon" or not reading.name:
            return []
        name: str | None = reading.name
        if is_japanese_card(reading):
            # У японських назвах пробілів немає ('ブロロロームex'), а модель інколи ставить 'ブロロローム ex'.
            ja_name = "".join(reading.name.split()) if is_japanese(reading.name) else reading.name
            if self._japanese and (found := await self._japanese.find_in_catalog(reading, ja_name, limit)):
                return await self._japanese.with_same_art(found)
            # Англійський каталог японських назв не знає — лише англійська назва від моделі.
            name = reading.name_en if reading.name_en or is_japanese(reading.name) else reading.name
        return await self.with_same_art(await self.find_in_catalog(reading, name, limit)) if name else []

    async def find_in_catalog(self, reading: CardReading, name: str, limit: int) -> list[CatalogCandidate]:
        local_id = local_number(reading.number)
        if self._lang == "ja" and reading.set_code:
            in_set = await self._from_set(name, [reading.set_code.strip()], local_id)
            if in_set:
                return in_set
        if reading.set_name:
            in_set = await self._from_set(name, reading.set_name, local_id)
            if in_set:
                return in_set

        items = await self._search(name, local_id, reading.hp)
        sets = await self._sets_or_empty()
        names = {s["id"]: s.get("name") for s in sets if "id" in s}
        age = {s["id"]: i for i, s in enumerate(sets) if "id" in s}  # TCGdex віддає сети від старих до нових

        candidates = [
            CatalogCandidate(
                id=i["id"],
                lang=self._lang,
                name=i["name"],
                number=i.get("localId"),
                set_name=names.get(set_of(i["id"])),
                image=card_image(i),
            )
            for i in items
        ]
        candidates.sort(
            key=lambda c: (
                set_match_rank(c.set_name, reading.set_name) if reading.set_name else 0,
                -age.get(set_of(c.id), -1),
            )
        )
        return candidates[: limit if local_id else max(limit, UNSURE_CANDIDATES)]

    async def with_same_art(self, candidates: list[CatalogCandidate]) -> list[CatalogCandidate]:
        """Кандидатам без фото — фото того самого арту з іншого випуску."""
        if not self._same_art:
            return candidates
        out = []
        for c in candidates:
            card = await self._card_or_none(c.id) if c.image is None else None
            art = await self._same_art.find(card, self._lang) if card else None
            out.append(c.model_copy(update={"image": art[0]}) if art else c)
        return out

    async def _card_or_none(self, card_id: str) -> Card | None:
        try:
            return await self._tcgdex.get_card(card_id)
        except UpstreamError:
            return None

    async def _search(self, name: str, local_id: str | None, hp: int | None) -> list[Card]:
        """Назва + номер → назва + HP → лише назва: номер часто не видно або прочитано неточно."""
        if local_id and (items := await self._tcgdex.search(name, local_id)):
            return items
        if hp and (items := await self._tcgdex.search(name, hp=hp)):
            return items
        return await self._tcgdex.search(name)

    async def _sets_or_empty(self) -> list[Card]:
        try:
            return await self._all_sets()
        except UpstreamError:
            log.warning("Сети TCGdex недоступні, кандидати без назв сетів", exc_info=True)
            return []

    async def _from_set(self, name: str, wanted_set: str | list[str], local_id: str | None) -> list[CatalogCandidate]:
        """Картки з такою назвою в сеті (назва сету або список кодів): спершу той самий номер, далі за номером."""
        try:
            sets = await self._all_sets()
            if isinstance(wanted_set, str):
                set_ids = match_sets(sets, wanted_set)
            else:
                codes = {c.lower() for c in wanted_set}
                set_ids = [s["id"] for s in sets if str(s.get("id", "")).lower() in codes]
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
                        lang=self._lang,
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


def is_japanese(text: str | None) -> bool:
    return bool(text and JAPANESE.search(text))


def is_japanese_card(reading: CardReading) -> bool:
    return (reading.language or "").strip().lower() in {"ja", "jp", "japanese"} or is_japanese(reading.name)


def set_of(card_id: str) -> str:
    """'30th-037' → '30th', '30th-c-014' → '30th-c': ID сету — усе до останнього дефіса."""
    return card_id.rsplit("-", 1)[0]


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

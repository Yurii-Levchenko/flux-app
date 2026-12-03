"""Фото карток і обкладинки сетів для ігор, де JustTCG зображень не дає (ADR-0014).

- One Piece — optcgapi.com: картку шукаємо за кодом (OP18-031); обкладинка сету — фото найдорожчої картки.
- Magic — Scryfall: картку шукаємо за кодом сету + collector number; обкладинка сету — іконка сету (SVG).

Не знайшли — повертаємо нічого, і застосунок показує наявну заглушку (код сету, назва й номер картки).
Помилка джерела фото не ламає ні список, ні ціну: фото — прикраса, а не дані.
Усе кешуємо на 24 години: обкладинки беремо з кешу, без запиту на кожну плитку.
"""

import asyncio
import logging
import re
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from app.core.cache import TTLCache
from app.core.errors import AppError
from app.integrations.optcgapi import SOURCE as OPTCG
from app.integrations.optcgapi import OpItem, OptcgClient
from app.integrations.scryfall import SOURCE as SCRYFALL
from app.integrations.scryfall import ScryfallClient, SfItem
from app.schemas import SetBrief

log = logging.getLogger("flux.images")

ALL = "all"
# Код картки One Piece: OP18-031, EB05-001, ST01-012, PRB01-001 → префікс сету (OP18, EB05, ST01, PRB01).
OP_NUMBER = re.compile(r"^([A-Z]{1,4})-?(\d{1,3})-\d{1,4}")
OP_SET_CODE = re.compile(r"([A-Z]{1,4})-?(\d{1,3})")
_PAREN = re.compile(r"\(([^)]*)\)")


@dataclass(frozen=True)
class ImageQuery:
    card_id: str
    name: str
    number: str | None
    set_name: str | None
    scryfall_id: str | None = None


@dataclass(frozen=True)
class CardImage:
    url: str
    source: str


class CardImageProvider(Protocol):
    source: str

    async def covers(self, sets: list[SetBrief]) -> dict[str, str]: ...

    async def images(self, queries: list[ImageQuery]) -> dict[str, CardImage]: ...


async def safely[T](what: str, call: Any, default: T) -> T:
    """Фото необов'язкові: збій джерела — у журнал, а відповідь іде далі без них."""
    try:
        result: T = await call
    except (AppError, httpx.HTTPError, ValueError) as e:
        log.warning("%s: %s", what, e)
        return default
    return result


# ---------- One Piece: optcgapi.com ----------
def op_code(text: str) -> str | None:
    """OP-17 → OP17; OP14-EB04 → OP14; EB05: … → EB05."""
    m = OP_SET_CODE.match(text.strip().upper())
    return f"{m.group(1)}{int(m.group(2)):02d}" if m else None


def qualifiers(name: str) -> frozenset[str]:
    """«Shanks (022) (Parallel)» → {"parallel"}: позначки варіанта без номера в дужках."""
    return frozenset(q.strip().lower() for q in _PAREN.findall(name) if q.strip() and not q.strip().isdigit())


def pick_variant(name: str, entries: list[OpItem]) -> OpItem:
    """Варіант картки з такими самими позначками (Parallel, Manga…); інакше базовий або перший альтернативний."""
    wanted = qualifiers(name)
    if exact := [e for e in entries if qualifiers(str(e.get("card_name") or "")) == wanted]:
        return exact[0]
    plain = [e for e in entries if not qualifiers(str(e.get("card_name") or ""))]
    alt = [e for e in entries if e not in plain]
    return ((alt or plain) if wanted else (plain or alt))[0]


class OnePieceImages:
    source = OPTCG

    def __init__(self, client: OptcgClient, ttl_seconds: float, max_entries: int) -> None:
        self._client = client
        self._ids: TTLCache[dict[str, str]] = TTLCache(ttl_seconds, 1)
        self._sets: TTLCache[list[OpItem]] = TTLCache(ttl_seconds, max_entries)
        self._warming: asyncio.Task[None] | None = None

    async def _set_ids(self) -> dict[str, str]:
        """Код сету (OP17, OP14, EB04) → ID в optcgapi (OP-17, OP14-EB04). Стартові колоди — ST-NN."""

        async def load() -> dict[str, str]:
            ids: dict[str, str] = {}
            for s in await self._client.all_sets():
                set_id = str(s.get("set_id") or "")
                for letters, digits in OP_SET_CODE.findall(set_id):
                    ids.setdefault(f"{letters}{int(digits):02d}", set_id)
            return ids

        return await self._ids.get_or_load(ALL, load)

    async def _optcg_id(self, code: str) -> str | None:
        if code.startswith("ST"):
            return f"ST-{code[2:]}"
        return (await self._set_ids()).get(code)

    async def _cards(self, optcg_id: str) -> list[OpItem]:
        return await self._sets.get_or_load(optcg_id, lambda: self._client.set_cards(optcg_id))

    async def images(self, queries: list[ImageQuery]) -> dict[str, CardImage]:
        found: dict[str, CardImage] = {}
        for q in queries:
            m = OP_NUMBER.match((q.number or "").upper())
            optcg_id = await self._optcg_id(f"{m.group(1)}{int(m.group(2)):02d}") if m else None
            if not optcg_id:
                continue
            number = (q.number or "").upper()
            entries = [c for c in await self._cards(optcg_id) if c.get("card_set_id") == number and c.get("card_image")]
            if entries:
                found[q.card_id] = CardImage(str(pick_variant(q.name, entries)["card_image"]), OPTCG)
        return found

    async def covers(self, sets: list[SetBrief]) -> dict[str, str]:
        """Найдорожча картка сету — з того, що вже в кеші. Решту довантажуємо у фоні: запит на сет раз на добу."""
        ids = await self._set_ids()
        wanted: dict[str, str] = {}
        for s in sets:
            code = op_code(s.code)
            optcg_id = (f"ST-{code[2:]}" if code.startswith("ST") else ids.get(code)) if code else None
            if optcg_id:
                wanted[s.id] = optcg_id
        covers: dict[str, str] = {}
        missing: list[str] = []
        for set_id, optcg_id in wanted.items():
            cards = self._sets.get(optcg_id)
            if cards is None:
                missing.append(optcg_id)
            elif priced := [c for c in cards if c.get("card_image")]:
                top = max(priced, key=lambda c: float(c.get("market_price") or 0))
                covers[set_id] = str(top["card_image"])
        if missing and (self._warming is None or self._warming.done()):
            self._warming = asyncio.create_task(self._warm(list(dict.fromkeys(missing))))
        return covers

    async def _warm(self, optcg_ids: list[str]) -> None:
        for optcg_id in optcg_ids:  # по черзі: клієнт і так робить паузу між запитами
            await safely(f"{OPTCG} {optcg_id}", self._cards(optcg_id), [])

    async def wait_warm(self) -> None:
        """Для тестів і скрипта прогріву: дочекатися фонового завантаження обкладинок."""
        if self._warming is not None:
            await self._warming


# ---------- Magic: Scryfall ----------
MTG_PREFIXES = ("promo pack: ", "universes beyond: ", "art series: ")
MTG_GENERIC = {"promo pack", "universes beyond", "art series", "commander", "archenemy", "secret lair"}


def mtg_names(name: str) -> list[str]:
    """Варіанти назви сету від точнішого до загальнішого (JustTCG і Scryfall називають сети по-різному):
    «Commander: Star Trek» → «star trek commander»; «Promo Pack: Bloomburrow» → «bloomburrow»;
    «Star Trek: Stardates» → … → «star trek» (іконка батьківського сету краща за відсутню)."""
    n = " ".join(name.lower().split())
    names = [n]
    names += [n.removeprefix(prefix) for prefix in MTG_PREFIXES if n.startswith(prefix)]
    for full in list(names):
        if ": " in full:
            head, tail = full.split(": ", 1)
            names += [f"{tail} {head}", tail] + ([head] if head not in MTG_GENERIC else [])
    return list(dict.fromkeys(names))


def scryfall_image(card: SfItem) -> str | None:
    """Повне зображення картки (не art crop): для двосторонніх — лицьова сторона."""
    uris = card.get("image_uris") or next(
        (f.get("image_uris") for f in card.get("card_faces") or [] if isinstance(f, dict) and f.get("image_uris")), None
    )
    if not isinstance(uris, dict):
        return None
    url = uris.get("normal") or uris.get("large") or uris.get("png")
    return str(url) if url else None


class MagicImages:
    source = SCRYFALL

    def __init__(self, client: ScryfallClient, ttl_seconds: float, max_entries: int) -> None:
        self._client = client
        self._sets: TTLCache[dict[str, SfItem]] = TTLCache(ttl_seconds, 1)
        self._cards: TTLCache[CardImage | None] = TTLCache(ttl_seconds, max_entries)

    async def _by_name(self) -> dict[str, SfItem]:
        async def load() -> dict[str, SfItem]:
            return {" ".join(str(s["name"]).lower().split()): s for s in await self._client.sets() if s.get("name")}

        return await self._sets.get_or_load(ALL, load)

    async def _set(self, name: str | None) -> SfItem | None:
        if not name:
            return None
        by_name = await self._by_name()
        return next((by_name[n] for n in mtg_names(name) if n in by_name), None)

    async def covers(self, sets: list[SetBrief]) -> dict[str, str]:
        covers: dict[str, str] = {}
        for s in sets:
            found = await self._set(s.name)
            if found and found.get("icon_svg_uri"):
                covers[s.id] = str(found["icon_svg_uri"])
        return covers

    async def images(self, queries: list[ImageQuery]) -> dict[str, CardImage]:
        found: dict[str, CardImage] = {}
        ask: dict[tuple[str, str], str] = {}  # ключ відповіді → card_id
        identifiers: list[dict[str, str]] = []
        for q in queries:
            cached = self._cards.get(q.card_id)
            if cached is not None:
                found[q.card_id] = cached
                continue
            sf_set = await self._set(q.set_name)
            if sf_set and q.number:
                ident = {"set": str(sf_set["code"]), "collector_number": q.number}
                ask[("set", f"{ident['set']}/{q.number}".lower())] = q.card_id
            elif q.scryfall_id:
                ident = {"id": q.scryfall_id}
                ask[("id", q.scryfall_id)] = q.card_id
            else:
                continue
            identifiers.append(ident)
        if not identifiers:
            return found
        for card in await self._client.collection(identifiers):
            url = scryfall_image(card)
            card_id = ask.get(("set", f"{card.get('set')}/{card.get('collector_number')}".lower())) or ask.get(
                ("id", str(card.get("id")))
            )
            if url and card_id:
                image = CardImage(url, SCRYFALL)
                self._cards.set(card_id, image)
                found[card_id] = image
        return found

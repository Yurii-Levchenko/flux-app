"""Каталог карток. Pokémon — TCGdex (безкоштовний, без ключа). Спорт — поки немає."""

import httpx

from app.core.config import settings
from app.schemas import CardReading, CatalogCandidate


def _local_id(number: str | None) -> str | None:
    """'4/102' -> '4', '025' -> '025'."""
    if not number:
        return None
    return number.split("/")[0].strip() or None


async def find_candidates(reading: CardReading, limit: int = 5) -> list[CatalogCandidate]:
    if reading.category != "pokemon" or not reading.name:
        return []

    params = {"name": reading.name}
    local_id = _local_id(reading.number)
    if local_id:
        params["localId"] = local_id

    async with httpx.AsyncClient(base_url=settings.tcgdex_base_url, timeout=10) as client:
        resp = await client.get("/cards", params=params)
        if resp.status_code == 200 and not resp.json() and local_id:
            # Номер міг бути прочитаний неточно — шукаємо лише за назвою.
            resp = await client.get("/cards", params={"name": reading.name})
        resp.raise_for_status()
        items = resp.json()[: limit * 3]

        candidates: list[CatalogCandidate] = []
        for item in items:
            candidates.append(
                CatalogCandidate(
                    id=item["id"],
                    name=item["name"],
                    number=item.get("localId"),
                    image=f"{item['image']}/high.webp" if item.get("image") else None,
                )
            )

    # Якщо модель прочитала сет — піднімаємо збіги за назвою сету вгору.
    if reading.set_name:
        details = await _set_names([c.id for c in candidates[: limit * 2]])
        for c in candidates:
            c.set_name = details.get(c.id)
        wanted = reading.set_name.strip().lower()

        def rank(c: CatalogCandidate) -> int:
            got = (c.set_name or "").strip().lower()
            if got == wanted:
                return 0
            return 1 if got and wanted in got else 2

        candidates.sort(key=rank)

    return candidates[:limit]


async def _set_names(card_ids: list[str]) -> dict[str, str]:
    out: dict[str, str] = {}
    async with httpx.AsyncClient(base_url=settings.tcgdex_base_url, timeout=10) as client:
        for cid in card_ids:
            r = await client.get(f"/cards/{cid}")
            name = (r.json().get("set") or {}).get("name") if r.status_code == 200 else None
            if name:
                out[cid] = name
    return out

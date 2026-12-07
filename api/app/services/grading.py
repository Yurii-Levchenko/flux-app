"""«Чи варто грейдити» з автоматичними цінами.

Ціни, передані користувачем, мають пріоритет. Яких немає — беремо за card_id:
Pokémon: raw — TCGplayer (USD) з TCGdex, PSA 9 / PSA 10 — PokemonPriceTracker (ADR-0013).
Спорт: raw і PSA — CardSight AI (ADR-0014). Для ігор без цін з грейдом порада недоступна (422).
"""

from app.core.errors import UnprocessableError
from app.domain import grading
from app.domain.valuation import pick_price
from app.schemas import GradeAdviceRequest, GradeAdviceResponse, PriceResponse
from app.schemas.grading import PriceField
from app.services.pricing import CardPriceService

USER = "user"
PRICES_UNAVAILABLE_CODE = "prices_unavailable"
PRICE_FIELDS: tuple[PriceField, ...] = ("raw_price", "psa9_price", "psa10_price")
GRADE_KEYS: dict[PriceField, str] = {"psa9_price": "PSA 9", "psa10_price": "PSA 10"}
FIELD_LABELS: dict[PriceField, str] = {"raw_price": "raw", "psa9_price": "PSA 9", "psa10_price": "PSA 10"}


class GradeAdviceService:
    def __init__(self, card_prices: CardPriceService) -> None:
        self._card_prices = card_prices

    async def advise(self, req: GradeAdviceRequest) -> GradeAdviceResponse:
        grading.check_probabilities(req)  # не витрачаємо запит до джерела на невалідні дані
        sources: dict[PriceField, str] = {f: USER for f in PRICE_FIELDS if getattr(req, f) is not None}
        missing = [f for f in PRICE_FIELDS if f not in sources]
        notes: list[str] = []

        if missing:
            if req.card_id is None:
                raise UnprocessableError(
                    "Вкажи card_id або всі ціни: raw_price, psa9_price, psa10_price", code=PRICES_UNAVAILABLE_CODE
                )
            price = await self._card_prices.get_price(req.card_id, req.category)
            found = auto_prices(price)
            still_missing = [f for f in missing if f not in found]
            if still_missing:
                labels = ", ".join(FIELD_LABELS[f] for f in still_missing)
                raise UnprocessableError(
                    f"Не вдалося автоматично отримати ціни ({labels}) для {price.name}. "
                    f"Передай їх вручну: {', '.join(still_missing)}. {' '.join(price.notes)}".strip(),
                    code=PRICES_UNAVAILABLE_CODE,
                )
            updates: dict[str, float] = {f: found[f][0] for f in missing}
            sources |= {f: found[f][1] for f in missing}
            req = req.model_copy(update=updates)
            if any(f in GRADE_KEYS for f in missing):
                notes = price.notes

        result = grading.advise(req)
        return result.model_copy(update={"price_sources": sources, "notes": [*notes, *result.notes]})


def auto_prices(price: PriceResponse) -> dict[PriceField, tuple[float, str]]:
    """Ціни з джерел: поле → (ціна USD, джерело)."""
    found: dict[PriceField, tuple[float, str]] = {}
    raw = pick_price(price, None)
    if raw is not None and raw.market:
        found["raw_price"] = (raw.market, raw.source)
    graded = price.graded or {}
    for field, key in GRADE_KEYS.items():
        if graded.get(key):
            found[field] = (graded[key], price.graded_source or "PokemonPriceTracker")
    return found

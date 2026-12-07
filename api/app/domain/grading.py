"""«Чи варто грейдити»: очікувана вартість після грейдингу проти продажу картки без грейду. Чиста логіка, без IO."""

from typing import Literal

from app.core.errors import UnprocessableError
from app.schemas import GradeAdviceRequest, GradeAdviceResponse

Recommendation = Literal["grade", "dont_grade", "borderline"]

# Поріг: рекомендуємо грейдити, якщо очікуваний прибуток > 20% від ціни raw.
GRADE_THRESHOLD = 0.20

# Тарифи PSA станом на листопад 2026 (psacard.com/pricing): (назва, ціна за картку, макс. заявлена вартість).
# PSA бере гроші за заявленою вартістю картки ПІСЛЯ грейду — тож тариф обираємо за ціною PSA 10.
PSA_TIERS: tuple[tuple[str, float, float], ...] = (
    ("Value", 39.99, 500),
    ("Standard", 59.99, 1_000),
    ("Priority", 79.99, 1_500),
    ("Express", 199, 2_500),
    ("Super Express", 349, 5_000),
    ("Premier", 599, 10_000),
)
OVER_MAX_NOTE = "Картка дорожча за $10,000 — PSA рахує такі індивідуально; беремо найвищий тариф з відомою ціною."

# Доставка до PSA і назад зі страховкою, USD [гіпотеза: ~$15 туди + ~$15 назад для однієї картки].
SHIPPING_ESTIMATE = 30.0

# Шанси PSA 10 / PSA 9 за станом, який обрав користувач [гіпотеза; далі — gem rate картки з GemRate].
CONDITION_ODDS: dict[str, tuple[float, float]] = {
    "mint": (0.5, 0.4),  # щойно з пакета, без видимих дефектів
    "near_mint": (0.3, 0.5),  # типова акуратна картка
    "worn": (0.03, 0.2),  # видимі подряпини, кути, центрування
}


def psa_fee(declared_value: float) -> tuple[str, float, bool]:
    """Тариф PSA для заявленої вартості: (назва, ціна, чи вийшли за найвищий тариф)."""
    for name, fee, max_value in PSA_TIERS:
        if declared_value <= max_value:
            return name, fee, False
    name, fee, _ = PSA_TIERS[-1]
    return name, fee, True


def check_probabilities(req: GradeAdviceRequest) -> None:
    if (req.p10 is None) != (req.p9 is None):
        raise UnprocessableError("Передай обидві ймовірності p10 і p9 або жодної (тоді — за станом картки)")
    if req.p10 is not None and req.p9 is not None and req.p10 + req.p9 > 1:
        raise UnprocessableError("p10 + p9 не може перевищувати 1")


def advise(req: GradeAdviceRequest) -> GradeAdviceResponse:
    """Усі три ціни мають бути відомі: пропущені заповнює сервіс (`services/grading.py`) з джерел цін."""
    check_probabilities(req)
    raw, psa9, psa10 = req.raw_price, req.psa9_price, req.psa10_price
    if raw is None or psa9 is None or psa10 is None:
        raise UnprocessableError("Потрібні ціни raw_price, psa9_price і psa10_price або card_id")

    condition = None
    if req.p10 is not None and req.p9 is not None:
        p10, p9 = req.p10, req.p9
    else:
        condition = req.condition
        p10, p9 = CONDITION_ODDS[condition]

    notes: list[str] = []
    service_level = None
    if req.grading_fee is not None:
        fee = req.grading_fee
        shipping = req.shipping_and_other if req.shipping_and_other is not None else 0.0
    else:
        service_level, fee, over_max = psa_fee(psa10)
        shipping = req.shipping_and_other if req.shipping_and_other is not None else SHIPPING_ESTIMATE
        if over_max:
            notes.append(OVER_MAX_NOTE)

    p_lower = 1 - p10 - p9
    # Нижчі грейди консервативно оцінюємо як ціну raw.
    ev_graded = p10 * psa10 + p9 * psa9 + p_lower * raw
    cost = fee + shipping
    profit = ev_graded - cost - raw
    roi = profit / (raw + cost)

    rec: Recommendation
    if profit > GRADE_THRESHOLD * raw:
        rec, text = "grade", "Грейдинг, імовірно, окупиться."
    elif profit < 0:
        rec, text = "dont_grade", "Очікувано втратиш гроші — краще продавати або тримати без грейду."
    else:
        rec, text = "borderline", "Виграш малий: вирішує лише впевненість у стані картки."

    explanation = (
        f"{text} Очікувана вартість після грейдингу ${ev_graded:,.2f} "
        f"(PSA 10 з імовірністю {p10:.0%}, PSA 9 — {p9:.0%}), "
        f"витрати ${cost:,.2f}, без грейду ${raw:,.2f}."
    )
    return GradeAdviceResponse(
        expected_value_graded=round(ev_graded, 2),
        expected_profit=round(profit, 2),
        roi=round(roi, 4),
        recommendation=rec,
        explanation=explanation,
        raw_price=raw,
        psa9_price=psa9,
        psa10_price=psa10,
        grading_fee=fee,
        service_level=service_level,
        shipping_and_other=shipping,
        p10=p10,
        p9=p9,
        condition=condition,
        notes=notes,
    )

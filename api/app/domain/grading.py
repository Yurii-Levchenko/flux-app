"""«Чи варто грейдити»: очікувана вартість після грейдингу проти продажу картки без грейду. Чиста логіка, без IO."""

from typing import Literal

from app.core.errors import UnprocessableError
from app.schemas import GradeAdviceRequest, GradeAdviceResponse

Recommendation = Literal["grade", "dont_grade", "borderline"]

# Поріг: рекомендуємо грейдити, якщо очікуваний прибуток > 20% від ціни raw.
GRADE_THRESHOLD = 0.20


def check_probabilities(req: GradeAdviceRequest) -> None:
    if req.p10 + req.p9 > 1:
        raise UnprocessableError("p10 + p9 не може перевищувати 1")


def advise(req: GradeAdviceRequest) -> GradeAdviceResponse:
    """Усі три ціни мають бути відомі: пропущені заповнює сервіс (`services/grading.py`) з джерел цін."""
    check_probabilities(req)
    raw, psa9, psa10 = req.raw_price, req.psa9_price, req.psa10_price
    if raw is None or psa9 is None or psa10 is None:
        raise UnprocessableError("Потрібні ціни raw_price, psa9_price і psa10_price або card_id")

    p_lower = 1 - req.p10 - req.p9
    # Нижчі грейди консервативно оцінюємо як ціну raw.
    ev_graded = req.p10 * psa10 + req.p9 * psa9 + p_lower * raw
    cost = req.grading_fee + req.shipping_and_other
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
        f"(PSA 10 з імовірністю {req.p10:.0%}, PSA 9 — {req.p9:.0%}), "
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
    )

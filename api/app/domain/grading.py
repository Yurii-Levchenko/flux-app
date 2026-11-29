"""«Чи варто грейдити»: очікувана вартість після грейдингу проти продажу картки без грейду. Чиста логіка, без IO."""

from typing import Literal

from app.core.errors import UnprocessableError
from app.schemas import GradeAdviceRequest, GradeAdviceResponse

Recommendation = Literal["grade", "dont_grade", "borderline"]

# Поріг: рекомендуємо грейдити, якщо очікуваний прибуток > 20% від ціни raw.
GRADE_THRESHOLD = 0.20


def advise(req: GradeAdviceRequest) -> GradeAdviceResponse:
    if req.p10 + req.p9 > 1:
        raise UnprocessableError("p10 + p9 не може перевищувати 1")

    p_lower = 1 - req.p10 - req.p9
    # Нижчі грейди консервативно оцінюємо як ціну raw.
    ev_graded = req.p10 * req.psa10_price + req.p9 * req.psa9_price + p_lower * req.raw_price
    cost = req.grading_fee + req.shipping_and_other
    profit = ev_graded - cost - req.raw_price
    roi = profit / (req.raw_price + cost)

    rec: Recommendation
    if profit > GRADE_THRESHOLD * req.raw_price:
        rec, text = "grade", "Грейдинг, імовірно, окупиться."
    elif profit < 0:
        rec, text = "dont_grade", "Очікувано втратиш гроші — краще продавати або тримати без грейду."
    else:
        rec, text = "borderline", "Виграш малий: вирішує лише впевненість у стані картки."

    explanation = (
        f"{text} Очікувана вартість після грейдингу ${ev_graded:,.2f} "
        f"(PSA 10 з імовірністю {req.p10:.0%}, PSA 9 — {req.p9:.0%}), "
        f"витрати ${cost:,.2f}, без грейду ${req.raw_price:,.2f}."
    )
    return GradeAdviceResponse(
        expected_value_graded=round(ev_graded, 2),
        expected_profit=round(profit, 2),
        roi=round(roi, 4),
        recommendation=rec,
        explanation=explanation,
    )

import pytest

from app.core.errors import UnprocessableError
from app.domain.grading import advise
from app.domain.valuation import (
    GRADED_AS_RAW_NOTE,
    UNPRICED_NOTE,
    Position,
    pick_price,
    summarize,
    value_item,
)
from app.schemas import GradeAdviceRequest, PriceResponse
from tests.fakes import CATALOG, eur, price, usd


def req(**kw: float | None) -> GradeAdviceRequest:
    base = {"raw_price": 100, "psa9_price": 200, "psa10_price": 600, "p10": 0.3, "p9": 0.5, "grading_fee": 25}
    return GradeAdviceRequest(**{**base, **kw})


class TestGrading:
    def test_profitable_grade(self) -> None:
        res = advise(req())
        # EV = 0.3·600 + 0.5·200 + 0.2·100 = 300; прибуток = 300 − 25 − 100 = 175
        assert res.expected_value_graded == 300
        assert res.expected_profit == 175
        assert res.roi == pytest.approx(175 / 125)
        assert res.recommendation == "grade"
        assert "окупиться" in res.explanation

    def test_loss_means_dont_grade(self) -> None:
        assert advise(req(psa9_price=105, psa10_price=130, p10=0.1)).recommendation == "dont_grade"

    def test_small_gain_is_borderline(self) -> None:
        # EV = 0.3·150 + 0.5·130 + 0.2·100 = 130; прибуток = 130 − 25 − 100 = 5 (< 20% від 100)
        assert advise(req(psa9_price=130, psa10_price=150)).recommendation == "borderline"

    def test_shipping_is_counted(self) -> None:
        assert advise(req(shipping_and_other=10)).expected_profit == 165

    def test_probabilities_over_one_rejected(self) -> None:
        with pytest.raises(UnprocessableError):
            advise(req(p10=0.7, p9=0.5))

    def test_missing_price_is_422(self) -> None:
        with pytest.raises(UnprocessableError, match="card_id"):
            advise(req(psa10_price=None))


class TestPickPrice:
    def test_explicit_variant(self) -> None:
        point = pick_price(CATALOG["sv1-1"], "reverseHolofoil")
        assert point is not None
        assert point.market == 0.5

    def test_priority_when_no_variant(self) -> None:
        point = pick_price(CATALOG["sv1-1"], None)
        assert point is not None
        assert point.variant == "normal"

    def test_unknown_variant_falls_back_to_priority(self) -> None:
        point = pick_price(CATALOG["sv1-1"], "galaxyFoil")
        assert point is not None
        assert point.variant == "normal"

    def test_first_usd_when_no_known_variant(self) -> None:
        point = pick_price(price("x", "X", eur(1), usd(7, "weirdVariant")), None)
        assert point is not None
        assert point.market == 7

    def test_never_uses_eur(self) -> None:
        assert pick_price(CATALOG["eur-only"], None) is None

    def test_ignores_zero_market(self) -> None:
        assert pick_price(PriceResponse(card_id="x", name="X", raw=[usd(0)]), None) is None


class TestValuation:
    def test_value_item_with_purchase(self) -> None:
        v = value_item(10.005, 3, 8)
        assert v.total_value == 30.02
        assert v.pnl == 6.02

    def test_value_item_without_purchase(self) -> None:
        assert value_item(10, 2, None).pnl is None

    def test_summarize(self) -> None:
        totals = summarize(
            [
                Position(quantity=2, purchase_price=800, total_value=2000, pnl=400, graded=False),
                Position(quantity=1, purchase_price=None, total_value=0.1, pnl=None, graded=True),
                Position(quantity=4, purchase_price=1, total_value=None, pnl=None, graded=False),
            ]
        )
        assert totals.total_value == 2000.1
        assert totals.total_cost == 1604
        assert totals.pnl == 400
        assert totals.cards_count == 7
        assert totals.unpriced_items == 1
        assert totals.notes == [GRADED_AS_RAW_NOTE, UNPRICED_NOTE]

    def test_summarize_empty(self) -> None:
        totals = summarize([])
        assert (totals.total_value, totals.total_cost, totals.pnl, totals.cards_count) == (0, None, None, 0)
        assert totals.notes == []

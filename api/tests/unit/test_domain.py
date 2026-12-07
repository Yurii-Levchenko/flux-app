import pytest

from app.core.errors import UnprocessableError
from app.domain.grading import OVER_MAX_NOTE, SHIPPING_ESTIMATE, advise, psa_fee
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

    def test_manual_fee_and_odds_echoed(self) -> None:
        res = advise(req())
        assert (res.grading_fee, res.shipping_and_other, res.service_level) == (25, 0, None)
        assert (res.p10, res.p9, res.condition) == (0.3, 0.5, None)

    def test_only_one_probability_rejected(self) -> None:
        with pytest.raises(UnprocessableError, match="обидві"):
            advise(req(p9=None))


class TestPsaFee:
    @pytest.mark.parametrize(
        ("value", "tier", "fee"),
        [(500, "Value", 39.99), (501, "Standard", 59.99), (1_500, "Priority", 79.99), (3_200, "Super Express", 349)],
    )
    def test_tier_by_declared_value(self, value: float, tier: str, fee: float) -> None:
        assert psa_fee(value) == (tier, fee, False)

    def test_over_max_uses_top_tier(self) -> None:
        assert psa_fee(25_000) == ("Premier", 599, True)


class TestAutoFeeAndCondition:
    def test_umbreon_flips_to_dont_grade(self) -> None:
        # Umbreon VMAX: raw 2100.43, PSA 9 1950, PSA 10 3200 → Super Express $349 + $30 доставка
        res = advise(GradeAdviceRequest(raw_price=2100.43, psa9_price=1950, psa10_price=3200, condition="near_mint"))
        assert (res.service_level, res.grading_fee, res.shipping_and_other) == ("Super Express", 349, SHIPPING_ESTIMATE)
        # EV = 0.3·3200 + 0.5·1950 + 0.2·2100.43 = 2355.09; прибуток = 2355.09 − 379 − 2100.43
        assert res.expected_profit == pytest.approx(-124.34, abs=0.01)
        assert res.recommendation == "dont_grade"
        assert (res.p10, res.p9, res.condition) == (0.3, 0.5, "near_mint")

    def test_condition_changes_odds(self) -> None:
        base = {"raw_price": 100, "psa9_price": 200, "psa10_price": 450}
        mint = advise(GradeAdviceRequest(**base, condition="mint"))
        worn = advise(GradeAdviceRequest(**base, condition="worn"))
        assert (mint.p10, mint.p9) == (0.5, 0.4)
        assert mint.recommendation == "grade"
        assert worn.recommendation == "dont_grade"

    def test_explicit_odds_beat_condition(self) -> None:
        res = advise(
            GradeAdviceRequest(raw_price=100, psa9_price=200, psa10_price=450, p10=0.1, p9=0.1, condition="mint")
        )
        assert (res.p10, res.p9, res.condition) == (0.1, 0.1, None)

    def test_manual_shipping_with_auto_fee(self) -> None:
        res = advise(GradeAdviceRequest(raw_price=100, psa9_price=200, psa10_price=450, shipping_and_other=5))
        assert (res.grading_fee, res.shipping_and_other) == (39.99, 5)

    def test_over_max_note(self) -> None:
        res = advise(GradeAdviceRequest(raw_price=5000, psa9_price=8000, psa10_price=20_000))
        assert res.service_level == "Premier"
        assert res.notes == [OVER_MAX_NOTE]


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

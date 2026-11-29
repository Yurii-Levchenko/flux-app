import os

os.environ["MOCK_MODE"] = "true"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.schemas import GradeAdviceRequest  # noqa: E402
from app.services.grading import advise  # noqa: E402
from app.services.pricing import _tcgplayer_points  # noqa: E402

client = TestClient(app)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_scan_mock_returns_card():
    r = client.post("/scan", files={"image": ("card.jpg", b"fake-bytes", "image/jpeg")})
    assert r.status_code == 200
    body = r.json()
    assert body["mock"] is True
    assert body["candidates"][0]["id"] == "base1-4"


def test_scan_rejects_empty_file():
    r = client.post("/scan", files={"image": ("card.jpg", b"", "image/jpeg")})
    assert r.status_code == 400


def _req(**kw):
    base = dict(raw_price=100, psa9_price=200, psa10_price=600, p10=0.3, p9=0.5, grading_fee=25)
    base.update(kw)
    return GradeAdviceRequest(**base)


def test_grade_advice_recommends_grading_when_profitable():
    res = advise(_req())
    # EV = 0.3*600 + 0.5*200 + 0.2*100 = 300; profit = 300 - 25 - 100 = 175
    assert res.expected_value_graded == 300
    assert res.expected_profit == 175
    assert res.recommendation == "grade"


def test_grade_advice_dont_grade_when_loss():
    res = advise(_req(psa9_price=105, psa10_price=130, p10=0.1))
    assert res.recommendation == "dont_grade"


def test_grade_advice_rejects_bad_probabilities():
    with pytest.raises(ValueError):
        advise(_req(p10=0.7, p9=0.5))


def test_grade_advice_endpoint():
    r = client.post("/grade-advice", json=_req().model_dump())
    assert r.status_code == 200
    assert r.json()["recommendation"] == "grade"


def test_tcgplayer_points_skip_meta_fields():
    tcg = {"unit": "USD", "updated": "2026-11-29", "holofoil": {"lowPrice": 1, "marketPrice": 2, "highPrice": 3}}
    pts = _tcgplayer_points(tcg)
    assert len(pts) == 1 and pts[0].variant == "holofoil" and pts[0].market == 2

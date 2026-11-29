import pytest

from app.schemas import GradeAdviceRequest
from app.services.grading import advise
from app.services.pricing import _tcgplayer_points


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "mock_mode": True, "database": "ok"}


def test_request_id_header(client):
    assert client.get("/health").headers.get("X-Request-ID")
    assert client.get("/health", headers={"X-Request-ID": "abc123"}).headers["X-Request-ID"] == "abc123"


def test_scan_rejects_empty_file(client):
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


def test_grade_advice_endpoint(client):
    r = client.post("/grade-advice", json=_req().model_dump())
    assert r.status_code == 200
    assert r.json()["recommendation"] == "grade"


def test_tcgplayer_points_skip_meta_fields():
    tcg = {"unit": "USD", "updated": "2026-11-29", "holofoil": {"lowPrice": 1, "marketPrice": 2, "highPrice": 3}}
    pts = _tcgplayer_points(tcg)
    assert len(pts) == 1 and pts[0].variant == "holofoil" and pts[0].market == 2


def test_unhandled_error_returns_500_with_request_id(client, monkeypatch):
    from app.services import grading

    def boom(_req):
        raise RuntimeError("boom")

    monkeypatch.setattr(grading, "advise", boom)
    # Той самий клієнт (один event loop), лише без проброшування помилки в тест.
    monkeypatch.setattr(client._transport, "raise_server_exceptions", False)
    r = client.post("/grade-advice", json=_req().model_dump(), headers={"X-Request-ID": "req-500"})
    assert r.status_code == 500
    assert r.json() == {"detail": "Внутрішня помилка сервера", "request_id": "req-500"}

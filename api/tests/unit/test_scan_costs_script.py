import pytest

from app.repositories.scans import CostRow
from app.scripts import scan_costs
from app.scripts.scan_costs import format_report


def test_report_empty() -> None:
    assert format_report([], None) == ["Справжніх сканів за весь час немає."]
    assert format_report([], 7) == ["Справжніх сканів за останні 7 дн. немає."]


def test_report_rows() -> None:
    rows = [
        CostRow("claude-opus-5-5", 3, 0.0125, 0.0375, 1500.4, 200.2, 2100.0),
        CostRow("m2", 1, None, None, None, None, None),
    ]
    lines = format_report(rows, 30)
    assert lines[0] == "Скани за останні 30 дн.:"
    assert "claude-opus-5-5: 3 сканів" in lines[1]
    for fragment in ("$0.0125", "$0.04", "1500/200", "2100 мс"):
        assert fragment in lines[1]
    assert "середня вартість —" in lines[2]


def test_main_prints_report(capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    async def fake_rows(days: int | None) -> list[CostRow]:
        assert days == 5
        return []

    monkeypatch.setattr(scan_costs, "load_rows", fake_rows)
    scan_costs.main(["--days", "5"])
    assert "за останні 5 дн." in capsys.readouterr().out


def test_load_rows_reads_database() -> None:
    import asyncio

    assert asyncio.run(scan_costs.load_rows(None)) == []

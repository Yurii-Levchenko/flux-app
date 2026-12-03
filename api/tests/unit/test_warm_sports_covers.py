"""Скрипт прогріву обкладинок спорту: відкриває перші N релізів через наш API (без мережі)."""

import httpx
import pytest

from app.scripts import warm_sports_covers

SETS = [{"id": f"r-{i}", "name": f"Release {i}", "year": "2026"} for i in range(5)]


def api(opened: list[str]) -> httpx.AsyncClient:
    def handle(request: httpx.Request) -> httpx.Response:
        assert request.url.params["category"] == "sports"
        if request.url.path == "/sets":
            return httpx.Response(
                200, json={"sets": [{**s, "logo": "/x" if s["id"] in opened else None} for s in SETS]}
            )
        opened.append(request.url.path.split("/")[2])
        return httpx.Response(200, json={"cards": []})

    return httpx.AsyncClient(transport=httpx.MockTransport(handle))


@pytest.mark.anyio
async def test_opens_first_releases_and_reports_covers() -> None:
    opened: list[str] = []
    covered = await warm_sports_covers.warm("https://api.test/", 3, api(opened), gap=0)
    assert opened == ["r-0", "r-1", "r-2"]
    assert covered == ["Release 0", "Release 1", "Release 2"]


def test_main(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    async def fake(api_url: str, count: int) -> list[str]:
        assert (api_url, count) == ("https://api.test", 2)
        return ["A"]

    monkeypatch.setattr(warm_sports_covers, "warm", fake)
    warm_sports_covers.main(["--api", "https://api.test", "--count", "2"])
    assert "Обкладинки є в 1 релізів" in capsys.readouterr().out

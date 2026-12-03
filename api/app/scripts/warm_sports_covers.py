"""Прогріти обкладинки спортивних релізів перед показом (ADR-0014): ≈ 20 запитів до CardSight AI.

Обкладинка релізу — фото першої картки з першої сторінки, яку сервер кешує на 24 години в пам'яті.
Тому скрипт не ходить у CardSight сам, а відкриває релізи через наш запущений API — і кеш наповнюється
саме на сервері. Після перезапуску сервера кеш порожній: запускати після деплою, перед показом.

Запуск з папки api/:
    python -m app.scripts.warm_sports_covers --api https://<адреса API> [--count 20]
"""

import argparse
import asyncio
from collections.abc import Sequence

import httpx

DEFAULT_COUNT = 20
# Пауза між релізами: ліміт CardSight — 4 запити на секунду.
GAP_SECONDS = 0.3
TIMEOUT_SECONDS = 60.0


async def warm(api: str, count: int, client: httpx.AsyncClient | None = None, gap: float = GAP_SECONDS) -> list[str]:
    """Повертає назви релізів, що отримали обкладинку."""
    own = client is None
    http = client or httpx.AsyncClient(timeout=TIMEOUT_SECONDS)
    base = api.rstrip("/")
    try:
        sets = (await http.get(f"{base}/sets", params={"category": "sports"})).raise_for_status().json()["sets"]
        for i, s in enumerate(sets[:count]):
            if i:
                await asyncio.sleep(gap)
            resp = await http.get(f"{base}/sets/{s['id']}/cards", params={"category": "sports"})
            print(f"{resp.status_code}  {s.get('year') or ''} {s['name']}")  # noqa: T201 — це консольний скрипт
        after = (await http.get(f"{base}/sets", params={"category": "sports"})).raise_for_status().json()["sets"]
        return [s["name"] for s in after if s.get("logo")]
    finally:
        if own:
            await http.aclose()


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--api", default="http://localhost:8000", help="адреса нашого API")
    parser.add_argument("--count", type=int, default=DEFAULT_COUNT, help="скільки перших релізів відкрити")
    args = parser.parse_args(argv)
    covered = asyncio.run(warm(args.api, args.count))
    print(f"Обкладинки є в {len(covered)} релізів")  # noqa: T201


if __name__ == "__main__":
    main()

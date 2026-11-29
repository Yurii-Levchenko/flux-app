"""Composition root: тут збираються всі залежності. Єдине місце, яке знає конкретні реалізації.

Контейнер створюється один раз при старті застосунку (lifespan) і закривається при зупинці.
"""

from dataclasses import dataclass

import anthropic
import httpx

from app.core.cache import TTLCache
from app.core.config import Settings
from app.integrations.claude import ClaudeRecognizer
from app.integrations.mock import MockRecognizer, StaticCatalog
from app.integrations.tcgdex import Card, TcgdexClient
from app.services.catalog import TcgdexCatalog
from app.services.ports import CardCatalog, CardRecognizer, PriceProvider
from app.services.pricing import TcgdexPriceProvider
from app.services.scan import ScanCostCalculator


@dataclass
class Container:
    settings: Settings
    http: httpx.AsyncClient
    prices: PriceProvider
    catalog: CardCatalog
    recognizer: CardRecognizer
    scan_costs: ScanCostCalculator

    async def aclose(self) -> None:
        await self.http.aclose()


def build_container(settings: Settings) -> Container:
    http = httpx.AsyncClient(
        base_url=settings.tcgdex_base_url,
        timeout=settings.http_timeout_seconds,
        limits=httpx.Limits(max_connections=settings.http_max_connections),
        transport=httpx.AsyncHTTPTransport(retries=settings.http_retries),
        headers={"User-Agent": "flux-api"},
    )
    card_cache: TTLCache[Card | None] = TTLCache(settings.price_cache_ttl_seconds, settings.card_cache_max_entries)
    tcgdex = TcgdexClient(http, card_cache)

    recognizer: CardRecognizer
    catalog: CardCatalog
    if settings.scan_is_mock:
        recognizer, catalog = MockRecognizer(), StaticCatalog()
    else:
        client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key)
        recognizer, catalog = ClaudeRecognizer(client, settings.claude_model), TcgdexCatalog(tcgdex)

    return Container(
        settings=settings,
        http=http,
        prices=TcgdexPriceProvider(tcgdex),
        catalog=catalog,
        recognizer=recognizer,
        scan_costs=ScanCostCalculator(settings.claude_input_price_per_mtok, settings.claude_output_price_per_mtok),
    )

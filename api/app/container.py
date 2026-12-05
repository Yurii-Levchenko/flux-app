"""Composition root: тут збираються всі залежності. Єдине місце, яке знає конкретні реалізації.

Контейнер створюється один раз при старті застосунку (lifespan) і закривається при зупинці.
"""

from dataclasses import dataclass, field

import anthropic
import httpx

from app.auth.supabase import SupabaseJwtVerifier
from app.core.cache import TTLCache
from app.core.config import Settings
from app.core.rate_limit import RateLimiter, SlidingWindowLimiter
from app.integrations.cardsight import CardSightClient
from app.integrations.claude import ClaudeRecognizer
from app.integrations.justtcg import JustTcgClient
from app.integrations.mock import MockRecognizer, StaticCatalog
from app.integrations.optcgapi import OptcgClient
from app.integrations.pokemonpricetracker import PokemonPriceTrackerClient
from app.integrations.scryfall import ScryfallClient
from app.integrations.tcgdex import Card, TcgdexClient
from app.schemas import TcgCategory
from app.services.card_art import SameArt, SameArtImages
from app.services.card_images import CardImageProvider, MagicImages, OnePieceImages
from app.services.catalog import TcgdexCatalog
from app.services.graded_prices import PokemonPriceTrackerGradedProvider
from app.services.ports import (
    CardCatalog,
    CardRecognizer,
    GradedPriceProvider,
    GradedPrices,
    PriceProvider,
    SetCatalog,
)
from app.services.price_history import SnapshotRunner
from app.services.pricing import TcgdexPriceProvider
from app.services.scan import ScanCostCalculator
from app.services.sports_catalog import CardSightCatalog
from app.services.tcg_catalogs import JUSTTCG_GAMES, JustTcgCatalog, TcgdexSetCatalog


@dataclass
class Container:
    settings: Settings
    http: httpx.AsyncClient
    prices: PriceProvider
    graded_prices: GradedPriceProvider | None
    # Сети, картки й ціни за категорією; категорії без ключа джерела тут немає (ADR-0014).
    catalogs: dict[TcgCategory, SetCatalog]
    sports: CardSightCatalog | None
    catalog: CardCatalog
    recognizer: CardRecognizer
    scan_costs: ScanCostCalculator
    token_verifier: SupabaseJwtVerifier | None
    scan_limiter: RateLimiter
    write_limiter: RateLimiter
    snapshots: SnapshotRunner = field(default_factory=SnapshotRunner)

    async def aclose(self) -> None:
        await self.http.aclose()


def build_container(settings: Settings, transport: httpx.AsyncBaseTransport | None = None) -> Container:
    """`transport` — для тестів (httpx.MockTransport); у проді — стандартний з повторами."""
    http = httpx.AsyncClient(
        base_url=settings.tcgdex_base_url,
        timeout=settings.http_timeout_seconds,
        limits=httpx.Limits(max_connections=settings.http_max_connections),
        transport=transport or httpx.AsyncHTTPTransport(retries=settings.http_retries),
        headers={"User-Agent": "flux-api"},
        follow_redirects=False,  # не йдемо за редиректами зовнішніх сервісів (SSRF)
    )
    card_cache: TTLCache[Card | None] = TTLCache(settings.price_cache_ttl_seconds, settings.card_cache_max_entries)
    tcgdex = TcgdexClient(http, card_cache)
    # Окремий кеш: відсутність картки в англійському каталозі не має ховати її в японському.
    ja_cache: TTLCache[Card | None] = TTLCache(settings.price_cache_ttl_seconds, settings.card_cache_max_entries)
    tcgdex_ja = TcgdexClient(http, ja_cache, settings.tcgdex_ja_base_url)
    art_cache: TTLCache[SameArt] = TTLCache(settings.catalog_cache_ttl_seconds, settings.card_cache_max_entries)
    same_art = SameArtImages(tcgdex_ja, art_cache)

    recognizer: CardRecognizer
    catalog: CardCatalog
    if settings.anthropic_api_key is None or settings.mock_mode:
        recognizer, catalog = MockRecognizer(), StaticCatalog()
    else:
        client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key.get_secret_value())
        recognizer, catalog = (
            ClaudeRecognizer(client, settings.claude_model),
            TcgdexCatalog(tcgdex, japanese=TcgdexCatalog(tcgdex_ja, lang="ja", same_art=same_art)),
        )

    catalogs, sports = _catalogs(settings, http, tcgdex)
    return Container(
        settings=settings,
        http=http,
        prices=TcgdexPriceProvider(tcgdex, tcgdex_ja, settings.eur_usd_rate, same_art),
        graded_prices=_graded_prices(settings, http),
        catalogs=catalogs,
        sports=sports,
        catalog=catalog,
        recognizer=recognizer,
        scan_costs=ScanCostCalculator(settings.claude_input_price_per_mtok, settings.claude_output_price_per_mtok),
        token_verifier=_token_verifier(settings, http),
        scan_limiter=SlidingWindowLimiter(settings.rate_limit_scan_per_minute),
        write_limiter=SlidingWindowLimiter(settings.rate_limit_write_per_minute),
    )


def _graded_prices(settings: Settings, http: httpx.AsyncClient) -> GradedPriceProvider | None:
    """PSA 9 / PSA 10 — лише з ключем PokemonPriceTracker; без нього /price працює з graded = null."""
    if settings.pokemonpricetracker_api_key is None:
        return None
    client = PokemonPriceTrackerClient(
        http, settings.pokemonpricetracker_api_key.get_secret_value(), settings.pokemonpricetracker_base_url
    )
    cache: TTLCache[GradedPrices | None] = TTLCache(
        settings.graded_price_cache_ttl_seconds, settings.card_cache_max_entries
    )
    return PokemonPriceTrackerGradedProvider(client, cache)


def _catalogs(
    settings: Settings, http: httpx.AsyncClient, tcgdex: TcgdexClient
) -> tuple[dict[TcgCategory, SetCatalog], CardSightCatalog | None]:
    ttl, size = settings.catalog_cache_ttl_seconds, settings.card_cache_max_entries
    catalogs: dict[TcgCategory, SetCatalog] = {"pokemon": TcgdexSetCatalog(tcgdex, ttl, size)}
    if settings.justtcg_api_key is not None:
        # Один клієнт і один ключ на всі ігри; кеш — окремий для кожної гри.
        client = JustTcgClient(http, settings.justtcg_api_key.get_secret_value(), settings.justtcg_base_url)
        for category in JUSTTCG_GAMES:
            catalogs[category] = JustTcgCatalog(
                client, category, settings.justtcg_page_size, ttl, size, images=_images(category, settings, http)
            )
    sports = None
    if settings.cardsight_api_key is not None:
        cs = CardSightClient(http, settings.cardsight_api_key.get_secret_value(), settings.cardsight_base_url)
        sports = CardSightCatalog(cs, settings.cardsight_page_size, ttl, size)
        catalogs["sports"] = sports
    return catalogs, sports


def _token_verifier(settings: Settings, http: httpx.AsyncClient) -> SupabaseJwtVerifier | None:
    if settings.auth_mode != "supabase" or not (settings.jwks_url and settings.jwt_issuer):
        return None
    secret = settings.supabase_jwt_secret.get_secret_value() if settings.supabase_jwt_secret else None
    return SupabaseJwtVerifier(
        http=http,
        jwks_url=settings.jwks_url,
        issuer=settings.jwt_issuer,
        audience=settings.jwt_audience,
        secret=secret,
        leeway_seconds=settings.jwt_leeway_seconds,
        jwks_cache_seconds=settings.jwks_cache_seconds,
    )


def _images(category: TcgCategory, settings: Settings, http: httpx.AsyncClient) -> CardImageProvider | None:
    """Фото для ігор, яких немає в JustTCG: One Piece — optcgapi.com, Magic — Scryfall; Yu-Gi-Oh!, Lorcana — ні."""
    ttl, size = settings.catalog_cache_ttl_seconds, settings.card_cache_max_entries
    if category == "onepiece":
        return OnePieceImages(OptcgClient(http, settings.optcgapi_base_url), ttl, size)
    if category == "magic":
        return MagicImages(ScryfallClient(http, settings.scryfall_base_url), ttl, size)
    return None

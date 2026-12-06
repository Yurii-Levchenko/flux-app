"""Налаштування з оточення або файлу .env (у api/ чи в корені репозиторію).

Безпечні значення за замовчуванням: автентифікація через Supabase, документація API вимкнена в продакшні.
Небезпечна конфігурація для продакшну зупиняє старт (див. `_production_guard`).
"""

from functools import cached_property
from pathlib import Path
from typing import Literal, Self

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

API_DIR = Path(__file__).resolve().parents[2]
PRODUCTION = "production"

AuthMode = Literal["supabase", "dev"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(API_DIR.parent / ".env", API_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        env_ignore_empty=True,  # порожні рядки в .env (КЛЮЧ=) — як незадані
    )

    environment: str = "local"
    log_level: str = "INFO"
    # text — для людини (локально), json — для збирачів логів (Filebeat, Loki, Better Stack).
    log_format: Literal["text", "json"] = "text"
    cors_origins: str = "*"
    # Swagger (/docs) і схема (/openapi.json). None — увімкнено всюди, крім продакшну.
    docs_enabled: bool | None = None

    # --- Автентифікація ---
    # supabase — перевірка JWT від Supabase Auth (OAuth Google/Apple, email, анонімний вхід).
    # dev — довіряємо заголовку X-User-Id. Лише для локальної розробки; у продакшні старт буде зупинено.
    auth_mode: AuthMode = "supabase"
    # Вхід без реєстрації: портфель прив'язаний до X-Device-Id (UUID, який генерує застосунок).
    # Токен Supabase, якщо він є, має пріоритет.
    device_auth_enabled: bool = True
    supabase_url: str | None = None  # https://<project>.supabase.co
    # Лише для старих проєктів із симетричним ключем (HS256). Нові проєкти підписують токени
    # асиметрично (ES256/RS256), і тоді ключ не потрібен: публічні ключі беремо з JWKS.
    supabase_jwt_secret: SecretStr | None = None
    # Секретний ключ (service_role / sb_secret_…) для Admin API: DELETE /me видаляє і вхід у Supabase Auth.
    # Без нього видаляються лише дані в нашій БД, а email і пароль лишаються в Supabase.
    supabase_service_role_key: SecretStr | None = None
    jwt_audience: str = "authenticated"
    jwt_leeway_seconds: int = 30
    jwks_cache_seconds: int = 600

    # --- Спостережуваність ---
    # /metrics (Prometheus). Якщо токен задано — потрібен Authorization: Bearer <токен>.
    # Без токена ендпоінт доступний лише поза продакшном.
    metrics_token: SecretStr | None = None
    # Трейсинг OpenTelemetry: вмикається, якщо задано endpoint (напр. Grafana Cloud OTLP).
    otel_exporter_otlp_endpoint: str | None = None
    otel_exporter_otlp_headers: SecretStr | None = None
    otel_service_name: str = "flux-api"
    # Сповіщення про помилки в Telegram (бот + чат команди).
    telegram_bot_token: SecretStr | None = None
    telegram_chat_id: str | None = None
    telegram_dedupe_seconds: int = 600
    # Один тестовий алерт під час старту — перевірити бота й чат без доступу до токена. Після перевірки вимкнути.
    telegram_test_alert: bool = False

    # --- Захист від зловживань ---
    rate_limit_scan_per_minute: int = 10
    rate_limit_write_per_minute: int = 60

    # --- Claude ---
    anthropic_api_key: SecretStr | None = None
    claude_model: str = "claude-opus-5-5"
    # Ціни моделі за 1M токенів, USD. Беремо з https://www.anthropic.com/pricing; без них вартість скану = null.
    claude_input_price_per_mtok: float | None = None
    claude_output_price_per_mtok: float | None = None
    # MOCK_MODE=true — /scan повертає тестову картку без виклику Claude.
    mock_mode: bool = False
    max_image_mb: int = 8
    # Скільки справжніх сканів на місяць дозволено одному користувачу; 0 — без ліміту.
    free_scans_per_month: int = 0

    # --- Каталог і ціни ---
    tcgdex_base_url: str = "https://api.tcgdex.net/v2/en"
    # Японські картки скану шукаємо в японському каталозі TCGdex.
    tcgdex_ja_base_url: str = "https://api.tcgdex.net/v2/ja"
    # Японські картки мають лише ціни Cardmarket (EUR); для портфеля (USD) перераховуємо за цим курсом. 0 — не рахуємо.
    eur_usd_rate: float = Field(default=1.16, ge=0)
    price_cache_ttl_seconds: int = 86400
    card_cache_max_entries: int = 10_000
    # Постійний кеш карток і цін у Postgres (cache_entries): переживає сон і перезапуск сервера.
    db_cache: bool = True
    # Ціни PSA 9 / PSA 10 (ADR-0013). Без ключа — graded = null з поясненням у notes.
    pokemonpricetracker_api_key: SecretStr | None = None
    pokemonpricetracker_base_url: str = "https://www.pokemonpricetracker.com/api/v2"
    # Не менше доби: ліміт кредитів малий, а джерело оновлює дані раз на добу.
    graded_price_cache_ttl_seconds: int = Field(default=86400, ge=86400)
    # Каталоги інших категорій (ADR-0014). Без ключа категорія віддає 503 source_not_configured.
    # One Piece, Magic, Yu-Gi-Oh!, Lorcana — ціни raw за станом картки, без грейду.
    justtcg_api_key: SecretStr | None = None
    justtcg_base_url: str = "https://api.justtcg.com/v1"
    # Безкоштовний ключ — до 20 карток за запит.
    justtcg_page_size: int = Field(default=20, ge=1, le=200)
    # Спортивні картки: каталог, ціни raw і PSA 9 / PSA 10 за продажами eBay.
    cardsight_api_key: SecretStr | None = None
    cardsight_base_url: str = "https://api.cardsight.ai"
    cardsight_page_size: int = Field(default=50, ge=1, le=100)
    # Фото карток і обкладинки сетів, яких немає в JustTCG (ADR-0014). Без ключів.
    scryfall_base_url: str = "https://api.scryfall.com"
    optcgapi_base_url: str = "https://optcgapi.com"
    # Не менше доби: ліміти безкоштовних ключів малі (JustTCG — 100 запитів на добу, CardSight — 750 на місяць).
    catalog_cache_ttl_seconds: int = Field(default=86400, ge=86400)

    # --- Вихідні HTTP-запити (один спільний клієнт із пулом з'єднань) ---
    http_timeout_seconds: float = 10.0
    http_max_connections: int = 100
    http_retries: int = 2

    # --- БД: SQLite локально, Postgres на сервері (postgresql://… перетворюється на драйвер asyncpg) ---
    database_url: str = f"sqlite+aiosqlite:///{(API_DIR / 'flux.db').as_posix()}"
    db_pool_size: int = 5
    db_max_overflow: int = 10
    # TLS до Postgres (Supabase його підтримує). None — увімкнено в продакшні.
    database_ssl: bool | None = None
    # Supabase connection pooler (PgBouncer, transaction mode) не підтримує підготовлені запити asyncpg.
    database_pgbouncer: bool = False
    # Без пулу з'єднань (тести, разові скрипти).
    db_null_pool: bool = False

    @field_validator("database_url")
    @classmethod
    def _async_driver(cls, v: str) -> str:
        """Supabase і Render дають postgresql://… — додаємо async-драйвер."""
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+asyncpg://" + v[len(prefix) :]
        return v

    @field_validator("supabase_url")
    @classmethod
    def _strip_slash(cls, v: str | None) -> str | None:
        return v.rstrip("/") if v else v

    @model_validator(mode="after")
    def _production_guard(self) -> Self:
        """Fail closed: краще не запуститися, ніж запуститися з дірою."""
        if self.auth_mode == "supabase" and not self.supabase_url:
            raise ValueError("AUTH_MODE=supabase потребує SUPABASE_URL")
        if not self.is_production:
            return self
        problems = []
        if self.auth_mode != "supabase":
            problems.append("AUTH_MODE має бути supabase (dev довіряє будь-якому X-User-Id)")
        if "*" in self.cors_origin_list:
            problems.append("CORS_ORIGINS не може бути * — вкажи домени застосунку")
        if self.is_sqlite:
            problems.append("DATABASE_URL має вказувати на Postgres")
        if problems:
            raise ValueError("Небезпечна конфігурація для продакшну: " + "; ".join(problems))
        return self

    @property
    def otel_headers_value(self) -> str | None:
        return self.otel_exporter_otlp_headers.get_secret_value() if self.otel_exporter_otlp_headers else None

    @property
    def telegram_enabled(self) -> bool:
        return self.telegram_bot_token is not None and bool(self.telegram_chat_id)

    @property
    def metrics_public(self) -> bool:
        """Чи віддавати /metrics без токена."""
        return self.metrics_token is None and not self.is_production

    @property
    def is_production(self) -> bool:
        return self.environment == PRODUCTION

    @property
    def show_docs(self) -> bool:
        return self.docs_enabled if self.docs_enabled is not None else not self.is_production

    @property
    def use_database_ssl(self) -> bool:
        if self.is_sqlite:
            return False
        return self.database_ssl if self.database_ssl is not None else self.is_production

    @property
    def scan_is_mock(self) -> bool:
        return self.mock_mode or self.anthropic_api_key is None

    @cached_property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    @property
    def jwt_issuer(self) -> str | None:
        return f"{self.supabase_url}/auth/v1" if self.supabase_url else None

    @property
    def jwks_url(self) -> str | None:
        return f"{self.supabase_url}/auth/v1/.well-known/jwks.json" if self.supabase_url else None


settings = Settings()

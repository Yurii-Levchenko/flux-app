"""Налаштування з оточення або файлу .env (у api/ чи в корені репозиторію)."""

from functools import cached_property
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

API_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(API_DIR.parent / ".env", API_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        env_ignore_empty=True,  # порожні рядки в .env (КЛЮЧ=) — як незадані
    )

    environment: str = "local"
    log_level: str = "INFO"
    cors_origins: str = "*"

    # Claude
    anthropic_api_key: str | None = None
    claude_model: str = "claude-opus-5-5"
    # Ціни моделі за 1M токенів, USD. Беремо з https://www.anthropic.com/pricing; без них вартість скану = null.
    claude_input_price_per_mtok: float | None = None
    claude_output_price_per_mtok: float | None = None
    # MOCK_MODE=true — /scan повертає тестову картку без виклику Claude.
    mock_mode: bool = False
    max_image_mb: int = 8
    # Скільки справжніх сканів на місяць дозволено одному користувачу; 0 — без ліміту.
    free_scans_per_month: int = 0

    # Каталог і ціни
    tcgdex_base_url: str = "https://api.tcgdex.net/v2/en"
    price_cache_ttl_seconds: int = 86400
    card_cache_max_entries: int = 10_000

    # Вихідні HTTP-запити (один спільний клієнт із пулом з'єднань)
    http_timeout_seconds: float = 10.0
    http_max_connections: int = 100
    http_retries: int = 2

    # БД: SQLite локально, Postgres на сервері (postgresql://… перетворюється на драйвер asyncpg).
    database_url: str = f"sqlite+aiosqlite:///{(API_DIR / 'flux.db').as_posix()}"

    # Пул з'єднань Postgres (для SQLite не використовується)
    db_pool_size: int = 5
    db_max_overflow: int = 10

    @field_validator("database_url")
    @classmethod
    def _async_driver(cls, v: str) -> str:
        """Supabase і Render дають postgresql://… — додаємо async-драйвер."""
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+asyncpg://" + v[len(prefix) :]
        return v

    @property
    def scan_is_mock(self) -> bool:
        return self.mock_mode or not self.anthropic_api_key

    @cached_property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


settings = Settings()

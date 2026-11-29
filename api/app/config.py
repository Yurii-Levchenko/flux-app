"""Налаштування з оточення (.env у корені репозиторію або api/)."""
import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()


def _bool(name: str, default: bool = False) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    anthropic_api_key: str | None = os.getenv("ANTHROPIC_API_KEY") or None
    claude_model: str = os.getenv("CLAUDE_MODEL", "claude-opus-5-5")
    # MOCK_MODE=true — /scan повертає тестову картку без виклику Claude (для розробки застосунку).
    mock_mode: bool = _bool("MOCK_MODE", default=False)
    tcgdex_base_url: str = os.getenv("TCGDEX_BASE_URL", "https://api.tcgdex.net/v2/en")
    price_cache_ttl_seconds: int = int(os.getenv("PRICE_CACHE_TTL_SECONDS", "86400"))
    max_image_mb: int = int(os.getenv("MAX_IMAGE_MB", "8"))
    cors_origins: str = os.getenv("CORS_ORIGINS", "*")
    # SQLite-файл портфелів. На Render без диска файл зникає після редеплою — для демо ок, далі Supabase.
    database_path: str = os.getenv("DATABASE_PATH", str(Path(__file__).resolve().parent.parent / "flux.db"))


settings = Settings()

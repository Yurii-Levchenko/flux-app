"""Хто робить запит. Береться лише з перевіреного токена (або з X-User-Id у dev-режимі)."""

import re
from dataclasses import dataclass

# ID користувача: UUID від Supabase або ID пристрою в dev-режимі. Жорсткий формат — без сюрпризів у логах і БД.
USER_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


@dataclass(frozen=True)
class Principal:
    user_id: str
    is_anonymous: bool = False
    provider: str | None = None  # google, apple, email, anonymous…

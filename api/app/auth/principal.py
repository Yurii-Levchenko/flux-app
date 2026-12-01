"""Хто робить запит: перевірений токен, X-Device-Id (вхід без реєстрації) або X-User-Id у dev-режимі."""

import re
import uuid
from dataclasses import dataclass

# ID користувача: UUID від Supabase або ID пристрою в dev-режимі. Жорсткий формат — без сюрпризів у логах і БД.
USER_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


@dataclass(frozen=True)
class Principal:
    user_id: str
    is_anonymous: bool = False
    provider: str | None = None  # google, apple, email, anonymous…


# Префікс відділяє користувачів-пристрої від Supabase: device_id, рівний чиємусь UUID, не відкриє чужий портфель.
DEVICE_USER_PREFIX = "device-"
DEVICE_PROVIDER = "device"


def parse_device_id(raw: str) -> str | None:
    """device_id — UUID, який застосунок генерує при першому запуску. Повертає нормалізований вигляд або None."""
    try:
        return str(uuid.UUID(raw.strip()))
    except ValueError:
        return None


def device_principal(device_id: str) -> Principal:
    return Principal(user_id=DEVICE_USER_PREFIX + device_id, is_anonymous=True, provider=DEVICE_PROVIDER)

"""Розпізнавання картки з фото через Claude (зір + структурований вивід)."""

import base64
from dataclasses import dataclass
from typing import Literal, cast

import anthropic
from anthropic.types import MessageParam

from app.core.config import settings
from app.schemas import CardReading

MediaType = Literal["image/jpeg", "image/png", "image/webp", "image/gif"]
ALLOWED_MEDIA_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}

PROMPT = """You are reading a photo of a single collectible trading card (Pokémon TCG or a sports card).
Extract only what is printed or clearly visible on the card:
- category: "pokemon", "sports" or "other";
- name: the card name (Pokémon cards) or the player's name (sports cards);
- set_name, number (exactly as printed, e.g. "4/102"), language, year if printed;
- variant (holo, reverse holo, 1st edition, parallel, refractor, etc.);
- is_graded / grade_company / grade if the card is in a grading slab.
Leave a field null if you cannot read it. Do not guess values that are not visible.
Set confidence from 0 to 1 for how sure you are about name + set + number together."""


class ScanError(Exception):
    """Помилка розпізнавання, яку можна показати користувачу."""

    def __init__(self, message: str, status_code: int = 422):
        super().__init__(message)
        self.status_code = status_code


_client: anthropic.AsyncAnthropic | None = None


def _get_client() -> anthropic.AsyncAnthropic:
    global _client
    if _client is None:
        _client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key)
    return _client


@dataclass
class ScanResult:
    reading: CardReading
    model: str
    input_tokens: int
    output_tokens: int


async def read_card(image_bytes: bytes, media_type: str) -> ScanResult:
    if media_type not in ALLOWED_MEDIA_TYPES:
        raise ScanError(f"Непідтримуваний формат фото: {media_type}", 415)

    image_b64 = base64.standard_b64encode(image_bytes).decode("utf-8")
    message: MessageParam = {
        "role": "user",
        "content": [
            {
                "type": "image",
                "source": {"type": "base64", "media_type": cast(MediaType, media_type), "data": image_b64},
            },
            {"type": "text", "text": PROMPT},
        ],
    }
    try:
        response = await _get_client().messages.parse(
            model=settings.claude_model,
            max_tokens=2048,
            messages=[message],
            output_format=CardReading,
        )
    except anthropic.RateLimitError as e:
        raise ScanError("Забагато запитів до моделі, спробуй за хвилину", 429) from e
    except anthropic.APIStatusError as e:
        raise ScanError(f"Помилка сервісу розпізнавання ({e.status_code})", 502) from e
    except anthropic.APIConnectionError as e:
        raise ScanError("Немає зв'язку з сервісом розпізнавання", 503) from e

    if response.stop_reason == "refusal":
        raise ScanError("Модель відмовилась обробляти це фото", 422)
    if response.parsed_output is None:
        raise ScanError("Не вдалося прочитати картку, спробуй інше фото", 422)
    return ScanResult(
        reading=response.parsed_output,
        model=response.model,
        input_tokens=response.usage.input_tokens,
        output_tokens=response.usage.output_tokens,
    )

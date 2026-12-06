"""Розпізнавання картки з фото через Claude (зір + структурований вивід)."""

import base64
from typing import Literal, cast

import anthropic
from anthropic.types import MessageParam

from app.core.errors import AppError, LimitExceededError, UnprocessableError, UnsupportedMediaError, UpstreamError
from app.schemas import CardReading
from app.services.ports import Recognition

MediaType = Literal["image/jpeg", "image/png", "image/webp", "image/gif"]
ALLOWED_MEDIA_TYPES: frozenset[str] = frozenset({"image/jpeg", "image/png", "image/webp", "image/gif"})

PROMPT = """You are reading a photo of a single collectible trading card.
Extract only what is printed or clearly visible on the card:
- category: which game the card belongs to — "pokemon" (Pokémon TCG), "onepiece" (One Piece Card Game),
  "magic" (Magic: The Gathering), "yugioh" (Yu-Gi-Oh!), "lorcana" (Disney Lorcana), "sports" (baseball,
  basketball, football, hockey, soccer and other sports cards) or "other" (anything else);
- name: the card name (games) or the player's name (sports cards), exactly as printed in the card's own
  language and script — do not translate (a Japanese card keeps its Japanese name, e.g. "リーリエのピッピex");
  for sports cards use only the player's name, without team or position; if the card shows several players
  (league leaders, combos), list every printed name in printed order joined by "/" without spaces,
  e.g. "Cal Raleigh/Kyle Schwarber";
- name_en: for a non-English card, the official English name of that card (e.g. "Lillie's Clefairy ex"),
  only if you are sure of the translation; otherwise null;
- language: the card's language code ("en", "ja", ...);
- set_code: the small set code printed at the bottom left (e.g. "sv3", "SV9", "PAL"), without the regulation mark;
- hp: the HP number printed at the top right (Pokémon cards);
- set_name, number (exactly as printed, e.g. "4/102" or "037/128" for Pokémon, "OP01-120" for One Piece,
  "157/274" for Magic, "LOB-EN001" for Yu-Gi-Oh!, "#271" or "RA-VW" on the back of sports cards), year if printed;
  for sports cards set_name is the product line (e.g. "Panini Prizm", "Topps Chrome", "Topps Heritage"), never the
  subset title printed on the card ("League Leaders", "Runs Batted In Ldrs", "Rookie Card") — leave it null if unsure;
  reprints keep the original number but add a small stamp on the artwork — e.g. a Pikachu "25" anniversary logo
  on a classic card (Charizard 4/102) means set_name "Celebrations: Classic Collection", not the original set;
- variant (holo, reverse holo, 1st edition, parallel, refractor, etc.);
- is_graded / grade_company / grade if the card is in a grading slab.
Leave a field null if you cannot read it. Do not guess values that are not visible.
Set confidence from 0 to 1 for how sure you are about name + set + number together."""


class ClaudeRecognizer:
    def __init__(self, client: anthropic.AsyncAnthropic, model: str, max_tokens: int = 2048) -> None:
        self._client = client
        self._model = model
        self._max_tokens = max_tokens

    async def recognize(self, image: bytes, media_type: str) -> Recognition:
        if media_type not in ALLOWED_MEDIA_TYPES:
            raise UnsupportedMediaError(f"Непідтримуваний формат фото: {media_type}")

        message: MessageParam = {
            "role": "user",
            "content": [
                {
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": cast("MediaType", media_type),
                        "data": base64.standard_b64encode(image).decode("ascii"),
                    },
                },
                {"type": "text", "text": PROMPT},
            ],
        }
        try:
            response = await self._client.messages.parse(
                model=self._model,
                max_tokens=self._max_tokens,
                messages=[message],
                output_format=CardReading,
            )
        except anthropic.RateLimitError as e:
            raise LimitExceededError("Забагато запитів до моделі, спробуй за хвилину") from e
        except anthropic.APIStatusError as e:
            raise UpstreamError(f"Помилка сервісу розпізнавання ({e.status_code})") from e
        except anthropic.APIConnectionError as e:
            raise AppError("Немає зв'язку з сервісом розпізнавання", status_code=503) from e

        if response.stop_reason == "refusal":
            raise UnprocessableError("Модель відмовилась обробляти це фото")
        if response.parsed_output is None:
            raise UnprocessableError("Не вдалося прочитати картку, спробуй інше фото")
        return Recognition(
            reading=response.parsed_output,
            model=response.model,
            input_tokens=response.usage.input_tokens,
            output_tokens=response.usage.output_tokens,
        )

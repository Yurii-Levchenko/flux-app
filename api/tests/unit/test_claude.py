"""ClaudeRecognizer з фейковим клієнтом Anthropic: перевіряємо запит і обробку відповідей та помилок."""

from types import SimpleNamespace
from typing import Any

import anthropic
import httpx
import pytest

from app.core.errors import AppError, LimitExceededError, UnprocessableError, UnsupportedMediaError, UpstreamError
from app.integrations.claude import PROMPT, ClaudeRecognizer
from app.schemas import CardReading

READING = CardReading(category="pokemon", name="Pikachu", confidence=0.9)
REQUEST = httpx.Request("POST", "https://api.anthropic.com/v1/messages")


def response(**overrides: Any) -> SimpleNamespace:
    base = {
        "stop_reason": "end_turn",
        "parsed_output": READING,
        "model": "claude-opus-5-5",
        "usage": SimpleNamespace(input_tokens=1200, output_tokens=150),
    }
    return SimpleNamespace(**{**base, **overrides})


class FakeMessages:
    def __init__(self, result: SimpleNamespace | Exception) -> None:
        self.result = result
        self.calls: list[dict[str, Any]] = []

    async def parse(self, **kwargs: Any) -> SimpleNamespace:
        self.calls.append(kwargs)
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def recognizer(result: SimpleNamespace | Exception) -> tuple[ClaudeRecognizer, FakeMessages]:
    messages = FakeMessages(result)
    client: Any = SimpleNamespace(messages=messages)
    return ClaudeRecognizer(client, model="claude-opus-5-5", max_tokens=512), messages


@pytest.mark.anyio
async def test_success_builds_request_and_returns_usage() -> None:
    rec, messages = recognizer(response())
    result = await rec.recognize(b"\xff\xd8img", "image/png")
    assert result.reading == READING
    assert (result.model, result.input_tokens, result.output_tokens, result.mock) == (
        "claude-opus-5-5",
        1200,
        150,
        False,
    )

    [call] = messages.calls
    assert call["model"] == "claude-opus-5-5"
    assert call["max_tokens"] == 512
    assert call["output_format"] is CardReading
    image, text = call["messages"][0]["content"]
    assert image["source"] == {"type": "base64", "media_type": "image/png", "data": "/9hpbWc="}
    assert text == {"type": "text", "text": PROMPT}


@pytest.mark.anyio
async def test_unsupported_media_type_does_not_call_api() -> None:
    rec, messages = recognizer(response())
    with pytest.raises(UnsupportedMediaError):
        await rec.recognize(b"x", "application/pdf")
    assert messages.calls == []


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("result", "error", "status"),
    [
        (response(stop_reason="refusal"), UnprocessableError, 422),
        (response(parsed_output=None), UnprocessableError, 422),
        (
            anthropic.RateLimitError("slow down", response=httpx.Response(429, request=REQUEST), body=None),
            LimitExceededError,
            429,
        ),
        (
            anthropic.InternalServerError("oops", response=httpx.Response(500, request=REQUEST), body=None),
            UpstreamError,
            502,
        ),
        (anthropic.APIConnectionError(request=REQUEST), AppError, 503),
    ],
)
async def test_errors_are_mapped(result: SimpleNamespace | Exception, error: type[AppError], status: int) -> None:
    rec, _ = recognizer(result)
    with pytest.raises(error) as exc:
        await rec.recognize(b"x", "image/jpeg")
    assert exc.value.status_code == status

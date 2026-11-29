"""Перевірка завантажених фото за вмістом, а не за заголовком Content-Type від клієнта (OWASP A06)."""

# Сигнатури форматів, які приймає модель розпізнавання.
_SIGNATURES: tuple[tuple[bytes, str], ...] = (
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"GIF87a", "image/gif"),
    (b"GIF89a", "image/gif"),
)
WEBP_RIFF, WEBP_TAG = b"RIFF", b"WEBP"


def sniff_media_type(data: bytes) -> str | None:
    """Справжній тип зображення за першими байтами; None — це не підтримуване зображення."""
    for signature, media_type in _SIGNATURES:
        if data.startswith(signature):
            return media_type
    if data[:4] == WEBP_RIFF and data[8:12] == WEBP_TAG:
        return "image/webp"
    return None

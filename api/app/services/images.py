"""Перевірка завантажених фото за вмістом, а не за заголовком Content-Type від клієнта (OWASP A06),
і підготовка аватарів груп."""

from io import BytesIO

from PIL import Image, ImageOps

AVATAR_PX = 256
# Захист від «декомпресійних бомб»: маленький файл, що розпаковується в гігантську картинку.
MAX_PIXELS = 40_000_000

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


class BadImageError(ValueError):
    """Файл не вдалося прочитати як зображення."""


def square_avatar(data: bytes, size: int = AVATAR_PX) -> bytes:
    """Обрізає фото по центру до квадрата, зменшує й перекодовує в JPEG.

    Перекодування прибирає EXIF (зокрема геодані з телефона); орієнтацію з EXIF спершу застосовуємо."""
    try:
        with Image.open(BytesIO(data)) as img:
            if img.width * img.height > MAX_PIXELS:
                raise BadImageError("Фото завелике")
            img.seek(0)  # анімований GIF — перший кадр
            frame = ImageOps.exif_transpose(img)
            if frame.mode in ("RGBA", "LA", "P"):
                rgba = frame.convert("RGBA")
                frame = Image.new("RGB", rgba.size, (255, 255, 255))
                frame.paste(rgba, mask=rgba.getchannel("A"))
            else:
                frame = frame.convert("RGB")
            square = ImageOps.fit(frame, (size, size), Image.Resampling.LANCZOS)
            out = BytesIO()
            square.save(out, "JPEG", quality=85, optimize=True)
            return out.getvalue()
    except (OSError, SyntaxError, Image.DecompressionBombError) as e:
        raise BadImageError("Не вдалося прочитати фото") from e

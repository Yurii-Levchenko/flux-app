from io import BytesIO

import pytest
from PIL import Image

from app.services import images
from app.services.images import BadImageError, square_avatar


def encode(img: Image.Image, fmt: str, **kw: object) -> bytes:
    out = BytesIO()
    img.save(out, fmt, **kw)
    return out.getvalue()


def test_crops_center_and_strips_exif() -> None:
    # Широке фото: ліва половина червона, права синя → по центру межа, обидва кольори лишаються.
    img = Image.new("RGB", (400, 100), (255, 0, 0))
    img.paste((0, 0, 255), (200, 0, 400, 100))
    exif = Image.Exif()
    exif[0x010F] = "PhoneMaker"
    pic = Image.open(BytesIO(square_avatar(encode(img, "JPEG", exif=exif))))
    assert pic.format == "JPEG"
    assert pic.size == (256, 256)
    assert pic.getexif().get(0x010F) is None
    assert pic.getpixel((10, 128))[0] > 200
    assert pic.getpixel((245, 128))[2] > 200


def test_applies_exif_rotation() -> None:
    # Фото 200 × 100, але EXIF каже «повернути на 90°»: червоне зверху після повороту має стати збоку.
    img = Image.new("RGB", (200, 100), (0, 0, 255))
    img.paste((255, 0, 0), (0, 0, 100, 100))
    exif = Image.Exif()
    exif[0x0112] = 6  # Rotate 90 CW
    pic = Image.open(BytesIO(square_avatar(encode(img, "JPEG", exif=exif), size=64)))
    assert pic.getpixel((32, 5))[0] > 200
    assert pic.getpixel((32, 58))[2] > 200


def test_palette_gif_and_grayscale() -> None:
    gif = Image.new("P", (50, 50), 0)
    gif.putpalette([0, 200, 0] * 256)
    assert Image.open(BytesIO(square_avatar(encode(gif, "GIF")))).mode == "RGB"
    gray = Image.new("L", (50, 80), 128)
    assert Image.open(BytesIO(square_avatar(encode(gray, "PNG")))).size == (256, 256)


def test_rejects_garbage_and_huge(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(BadImageError):
        square_avatar(b"not an image")
    monkeypatch.setattr(images, "MAX_PIXELS", 100)
    with pytest.raises(BadImageError, match="завелике"):
        square_avatar(encode(Image.new("RGB", (20, 20)), "PNG"))

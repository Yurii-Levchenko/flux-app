from fastapi import APIRouter, File, UploadFile

from app.api.deps import OptionalPrincipalDep, ScanServiceDep, SettingsDep, scan_rate_limit
from app.core.errors import BadRequestError, PayloadTooLargeError, UnsupportedMediaError
from app.schemas import ScanResponse
from app.services.images import sniff_media_type

router = APIRouter(tags=["scan"])
BYTES_IN_MB = 1024 * 1024


@router.post("/scan", response_model=ScanResponse, dependencies=[scan_rate_limit])
async def scan(
    service: ScanServiceDep,
    settings: SettingsDep,
    principal: OptionalPrincipalDep,
    image: UploadFile = File(..., description="Фото картки: JPEG, PNG, WebP, GIF"),
) -> ScanResponse:
    max_bytes = settings.max_image_mb * BYTES_IN_MB
    data = await image.read(max_bytes + 1)  # не читаємо в пам'ять більше, ніж дозволено
    if len(data) > max_bytes:
        raise PayloadTooLargeError(f"Фото більше за {settings.max_image_mb} МБ")
    if not data:
        raise BadRequestError("Порожній файл")
    media_type = sniff_media_type(data)  # тип за вмістом, а не за Content-Type від клієнта
    if media_type is None:
        raise UnsupportedMediaError("Файл не є зображенням JPEG, PNG, WebP або GIF")
    user_id = principal.user_id if principal else None
    if service.limit_enabled and user_id is None:
        raise BadRequestError("Потрібен вхід: діє ліміт безкоштовних сканів")
    return await service.scan(user_id, data, media_type)

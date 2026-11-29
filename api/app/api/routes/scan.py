from fastapi import APIRouter, File, UploadFile

from app.api.deps import OptionalUserDep, ScanServiceDep, SettingsDep
from app.core.errors import BadRequestError, PayloadTooLargeError
from app.schemas import ScanResponse

router = APIRouter(tags=["scan"])
BYTES_IN_MB = 1024 * 1024


@router.post("/scan", response_model=ScanResponse)
async def scan(
    service: ScanServiceDep,
    settings: SettingsDep,
    user_id: OptionalUserDep,
    image: UploadFile = File(..., description="Фото картки: JPEG, PNG, WebP"),
) -> ScanResponse:
    data = await image.read()
    if len(data) > settings.max_image_mb * BYTES_IN_MB:
        raise PayloadTooLargeError(f"Фото більше за {settings.max_image_mb} МБ")
    if not data:
        raise BadRequestError("Порожній файл")
    if service.limit_enabled and user_id is None:
        raise BadRequestError("Потрібен заголовок X-User-Id: діє ліміт безкоштовних сканів")
    return await service.scan(user_id, data, image.content_type or "")

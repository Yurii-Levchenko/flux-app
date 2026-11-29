from fastapi import APIRouter, File, HTTPException, UploadFile

from app.api.deps import OptionalUserDep, SessionDep
from app.core.config import settings
from app.schemas import ScanResponse
from app.services import scan as scan_service
from app.services.scanner import ScanError

router = APIRouter(tags=["scan"])


@router.post("/scan", response_model=ScanResponse)
async def scan(
    session: SessionDep,
    user_id: OptionalUserDep,
    image: UploadFile = File(..., description="Фото картки: JPEG, PNG, WebP"),
) -> ScanResponse:
    data = await image.read()
    if len(data) > settings.max_image_mb * 1024 * 1024:
        raise HTTPException(413, f"Фото більше за {settings.max_image_mb} МБ")
    if not data:
        raise HTTPException(400, "Порожній файл")
    if settings.free_scans_per_month and user_id is None and not settings.scan_is_mock:
        raise HTTPException(400, "Потрібен заголовок X-User-Id: діє ліміт безкоштовних сканів")

    try:
        return await scan_service.run_scan(session, user_id, data, image.content_type or "")
    except scan_service.ScanLimitExceeded as e:
        raise HTTPException(
            429, f"Безкоштовні скани на цей місяць закінчилися ({settings.free_scans_per_month}). Оформи PRO."
        ) from e
    except ScanError as e:
        raise HTTPException(e.status_code, str(e)) from e

"""Акаунт поточного користувача: профіль, експорт даних, видалення."""

from fastapi import APIRouter, Response, status

from app.api.deps import AccountServiceDep, UserDep, write_rate_limit
from app.schemas import AccountExport, MeResponse

router = APIRouter(prefix="/me", tags=["account"])


@router.get("", response_model=MeResponse)
async def me(service: AccountServiceDep, user_id: UserDep) -> MeResponse:
    return await service.me(user_id)


@router.get("/export", response_model=AccountExport)
async def export(service: AccountServiceDep, user_id: UserDep) -> AccountExport:
    """Усі дані користувача, які зберігає бекенд (право на доступ і перенесення, GDPR ст. 15, 20)."""
    return await service.export(user_id)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT, dependencies=[write_rate_limit])
async def delete_me(service: AccountServiceDep, user_id: UserDep) -> Response:
    """Видалити портфель і профіль (право на видалення, GDPR ст. 17; вимога App Store)."""
    await service.delete(user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

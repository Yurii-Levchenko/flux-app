"""Портфель без реєстрації: прив'язаний до device_id, який генерує застосунок (заголовок X-Device-Id).
Доступ лише до власних позицій: користувач береться із заголовка, не з тіла запиту."""

from fastapi import APIRouter, Response, status

from app.api.deps import PortfolioServiceDep, UserDep, write_rate_limit
from app.schemas import PortfolioItem, PortfolioItemCreate, PortfolioResponse

router = APIRouter(prefix="/portfolio", tags=["portfolio"])


@router.post(
    "",
    response_model=PortfolioItem,
    status_code=status.HTTP_201_CREATED,
    dependencies=[write_rate_limit],
    summary="Додати картку в колекцію",
)
async def add_item(item: PortfolioItemCreate, service: PortfolioServiceDep, user_id: UserDep) -> PortfolioItem:
    return await service.add_item(user_id, item)


@router.get("", response_model=PortfolioResponse, summary="Колекція і її загальна вартість")
async def get_portfolio(service: PortfolioServiceDep, user_id: UserDep) -> PortfolioResponse:
    return await service.get_portfolio(user_id)


@router.delete(
    "/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[write_rate_limit],
    summary="Видалити картку з колекції",
)
async def delete_item(item_id: int, service: PortfolioServiceDep, user_id: UserDep) -> Response:
    await service.delete_item(user_id, item_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

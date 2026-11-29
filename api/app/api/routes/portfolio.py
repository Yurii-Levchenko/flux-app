"""Портфель поточного користувача. Доступ лише до власних позицій: user_id береться з токена, не з запиту."""

from fastapi import APIRouter, Response, status

from app.api.deps import PortfolioServiceDep, UserDep, write_rate_limit
from app.schemas import PortfolioItem, PortfolioItemCreate, PortfolioItemUpdate, PortfolioResponse

router = APIRouter(prefix="/portfolio", tags=["portfolio"])


@router.get("", response_model=PortfolioResponse)
async def get_portfolio(service: PortfolioServiceDep, user_id: UserDep) -> PortfolioResponse:
    return await service.get_portfolio(user_id)


@router.post(
    "/items", response_model=PortfolioItem, status_code=status.HTTP_201_CREATED, dependencies=[write_rate_limit]
)
async def add_item(item: PortfolioItemCreate, service: PortfolioServiceDep, user_id: UserDep) -> PortfolioItem:
    return await service.add_item(user_id, item)


@router.get("/items/{item_id}", response_model=PortfolioItem)
async def get_item(item_id: int, service: PortfolioServiceDep, user_id: UserDep) -> PortfolioItem:
    return await service.get_item(user_id, item_id)


@router.patch("/items/{item_id}", response_model=PortfolioItem, dependencies=[write_rate_limit])
async def update_item(
    item_id: int, changes: PortfolioItemUpdate, service: PortfolioServiceDep, user_id: UserDep
) -> PortfolioItem:
    return await service.update_item(user_id, item_id, changes)


@router.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[write_rate_limit])
async def delete_item(item_id: int, service: PortfolioServiceDep, user_id: UserDep) -> Response:
    await service.delete_item(user_id, item_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

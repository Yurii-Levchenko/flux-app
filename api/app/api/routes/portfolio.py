"""Портфель. Акаунтів поки немає: застосунок генерує UUID пристрою і передає його в X-User-Id."""

import httpx
from fastapi import APIRouter, HTTPException, Response

from app.api.deps import SessionDep, UserDep
from app.schemas import PortfolioItem, PortfolioItemCreate, PortfolioItemUpdate, PortfolioResponse
from app.services import portfolio, pricing

router = APIRouter(prefix="/portfolio", tags=["portfolio"])
NOT_FOUND = "Позицію не знайдено"


@router.get("", response_model=PortfolioResponse)
async def get_portfolio(session: SessionDep, user_id: UserDep) -> PortfolioResponse:
    return await portfolio.get_portfolio(session, user_id)


@router.post("/items", response_model=PortfolioItem, status_code=201)
async def add_item(item: PortfolioItemCreate, session: SessionDep, user_id: UserDep) -> PortfolioItem:
    try:
        return await portfolio.add_item(session, user_id, item)
    except pricing.CardNotFound as e:
        raise HTTPException(404, f"Картку {item.card_id} не знайдено в каталозі") from e
    except httpx.HTTPError as e:
        raise HTTPException(502, "Каталог недоступний, спробуй пізніше") from e


@router.get("/items/{item_id}", response_model=PortfolioItem)
async def get_item(item_id: int, session: SessionDep, user_id: UserDep) -> PortfolioItem:
    try:
        return await portfolio.get_item(session, user_id, item_id)
    except portfolio.ItemNotFound as e:
        raise HTTPException(404, NOT_FOUND) from e


@router.patch("/items/{item_id}", response_model=PortfolioItem)
async def update_item(
    item_id: int, changes: PortfolioItemUpdate, session: SessionDep, user_id: UserDep
) -> PortfolioItem:
    try:
        return await portfolio.update_item(session, user_id, item_id, changes)
    except portfolio.ItemNotFound as e:
        raise HTTPException(404, NOT_FOUND) from e


@router.delete("/items/{item_id}", status_code=204)
async def delete_item(item_id: int, session: SessionDep, user_id: UserDep) -> Response:
    try:
        await portfolio.delete_item(session, user_id, item_id)
    except portfolio.ItemNotFound as e:
        raise HTTPException(404, NOT_FOUND) from e
    return Response(status_code=204)

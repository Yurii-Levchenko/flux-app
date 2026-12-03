from typing import Annotated

from fastapi import APIRouter, Path

from app.api.deps import CardPriceServiceDep
from app.schemas import PriceResponse
from app.schemas.portfolio import CARD_ID_PATTERN

router = APIRouter(tags=["prices"])
CardId = Annotated[str, Path(pattern=CARD_ID_PATTERN, max_length=64, description="ID картки з каталогу")]


@router.get("/price/{card_id}", response_model=PriceResponse)
async def price(card_id: CardId, prices: CardPriceServiceDep) -> PriceResponse:
    return await prices.get_price(card_id)

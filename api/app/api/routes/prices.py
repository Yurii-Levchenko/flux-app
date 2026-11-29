from fastapi import APIRouter

from app.api.deps import PricesDep
from app.schemas import PriceResponse

router = APIRouter(tags=["prices"])


@router.get("/price/{card_id}", response_model=PriceResponse)
async def price(card_id: str, prices: PricesDep) -> PriceResponse:
    return await prices.get_price(card_id)

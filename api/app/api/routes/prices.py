import httpx
from fastapi import APIRouter, HTTPException

from app.schemas import PriceResponse
from app.services import pricing

router = APIRouter(tags=["prices"])


@router.get("/price/{card_id}", response_model=PriceResponse)
async def price(card_id: str) -> PriceResponse:
    try:
        return await pricing.get_price(card_id)
    except pricing.CardNotFound as e:
        raise HTTPException(404, f"Картку {card_id} не знайдено") from e
    except httpx.HTTPError as e:
        raise HTTPException(502, "Джерело цін недоступне") from e

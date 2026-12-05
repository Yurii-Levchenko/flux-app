from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Path, Query, status

from app.api.deps import CardPriceServiceDep, ContainerDep, PriceHistoryServiceDep, PricesDep, SessionDep, SettingsDep
from app.db.session import SessionLocal
from app.repositories.prices import PriceSnapshotRepository
from app.schemas import (
    DEFAULT_CATEGORY,
    FxResponse,
    PriceHistoryResponse,
    PriceResponse,
    SnapshotRunResponse,
    TcgCategory,
)
from app.schemas.portfolio import CARD_ID_PATTERN
from app.services.price_history import today

router = APIRouter(tags=["prices"])
CardId = Annotated[str, Path(pattern=CARD_ID_PATTERN, max_length=64, description="ID картки з каталогу")]


@router.get("/price/{card_id}", response_model=PriceResponse)
async def price(
    card_id: CardId,
    prices: CardPriceServiceDep,
    history: PriceHistoryServiceDep,
    category: Annotated[TcgCategory, Query(description="Каталог картки")] = DEFAULT_CATEGORY,
) -> PriceResponse:
    result = await prices.get_price(card_id, category)
    if category == "pokemon":
        await history.record(result)  # кожен перегляд поповнює історію цін (раз на день на картку)
    return result


@router.get("/fx", response_model=FxResponse)
async def fx(settings: SettingsDep) -> FxResponse:
    """Курс EUR→USD, за яким застосунок показує всі ціни в одній валюті (налаштування «Валюта»)."""
    return FxResponse(eur_usd=settings.eur_usd_rate or None)


@router.get("/price-history/{card_id}", response_model=PriceHistoryResponse)
async def price_history(
    card_id: CardId,
    history: PriceHistoryServiceDep,
    days: Annotated[int, Query(ge=1, le=3650, description="За скільки останніх днів")] = 365,
) -> PriceHistoryResponse:
    return await history.history(card_id, days)


@router.post("/price-history/snapshot", response_model=SnapshotRunResponse, status_code=status.HTTP_202_ACCEPTED)
async def snapshot_prices(
    container: ContainerDep, prices: PricesDep, session: SessionDep, background: BackgroundTasks
) -> SnapshotRunResponse:
    """Щоденний знімок цін карток із колекцій і вішлістів (викликає GitHub Actions за розкладом).

    Без ключа: прохід ідемпотентний — раз на добу на процес, а вже записані за сьогодні картки пропускаються."""
    day = today()
    cards = len(await PriceSnapshotRepository(session).tracked_card_ids())
    if not container.snapshots.claim(day):
        return SnapshotRunResponse(started=False, cards=cards)
    background.add_task(container.snapshots.run, prices, SessionLocal, day)
    return SnapshotRunResponse(started=True, cards=cards)

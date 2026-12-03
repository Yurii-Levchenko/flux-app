from fastapi import APIRouter

from app.api.deps import GradeAdviceServiceDep
from app.schemas import GradeAdviceRequest, GradeAdviceResponse

router = APIRouter(tags=["grading"])


@router.post("/grade-advice", response_model=GradeAdviceResponse)
async def grade_advice(req: GradeAdviceRequest, service: GradeAdviceServiceDep) -> GradeAdviceResponse:
    """Ціни з запиту мають пріоритет; яких немає — беремо за `card_id` (raw — TCGdex, PSA — PokemonPriceTracker)."""
    return await service.advise(req)

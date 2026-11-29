from fastapi import APIRouter

from app.domain import grading
from app.schemas import GradeAdviceRequest, GradeAdviceResponse

router = APIRouter(tags=["grading"])


@router.post("/grade-advice", response_model=GradeAdviceResponse)
async def grade_advice(req: GradeAdviceRequest) -> GradeAdviceResponse:
    return grading.advise(req)

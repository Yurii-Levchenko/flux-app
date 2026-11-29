from fastapi import APIRouter, HTTPException

from app.schemas import GradeAdviceRequest, GradeAdviceResponse
from app.services import grading

router = APIRouter(tags=["grading"])


@router.post("/grade-advice", response_model=GradeAdviceResponse)
async def grade_advice(req: GradeAdviceRequest) -> GradeAdviceResponse:
    try:
        return grading.advise(req)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e

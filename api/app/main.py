"""Flux API — бекенд MVP. Документація контракту: /docs (Swagger) або /openapi.json."""
import httpx
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.schemas import (
    CardReading,
    CatalogCandidate,
    GradeAdviceRequest,
    GradeAdviceResponse,
    PriceResponse,
    ScanResponse,
)
from app.services import catalog, grading, pricing, scanner

app = FastAPI(title="Flux API", version="0.1.0", description="AI-сканер колекційних карток: скан, ціна, порада щодо грейду.")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",")],
    allow_methods=["*"],
    allow_headers=["*"],
)

MOCK_SCAN = ScanResponse(
    reading=CardReading(
        category="pokemon",
        name="Charizard",
        set_name="Base Set",
        number="4/102",
        language="en",
        year=1999,
        variant="holo",
        confidence=0.93,
    ),
    candidates=[
        CatalogCandidate(
            id="base1-4",
            name="Charizard",
            number="4",
            set_name="Base Set",
            image="https://assets.tcgdex.net/en/base/base1/4/high.webp",
        )
    ],
    mock=True,
)


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "mock_mode": settings.mock_mode or not settings.anthropic_api_key}


@app.post("/scan", response_model=ScanResponse)
async def scan(image: UploadFile = File(..., description="Фото картки: JPEG, PNG, WebP")) -> ScanResponse:
    data = await image.read()
    if len(data) > settings.max_image_mb * 1024 * 1024:
        raise HTTPException(413, f"Фото більше за {settings.max_image_mb} МБ")
    if not data:
        raise HTTPException(400, "Порожній файл")

    if settings.mock_mode or not settings.anthropic_api_key:
        return MOCK_SCAN

    try:
        reading = await scanner.read_card(data, image.content_type or "")
    except scanner.ScanError as e:
        raise HTTPException(e.status_code, str(e)) from e

    try:
        candidates = await catalog.find_candidates(reading)
    except httpx.HTTPError:
        candidates = []  # каталог недоступний — повертаємо хоча б те, що прочитали
    return ScanResponse(reading=reading, candidates=candidates)


@app.get("/price/{card_id}", response_model=PriceResponse)
async def price(card_id: str) -> PriceResponse:
    try:
        return await pricing.get_price(card_id)
    except pricing.CardNotFound as e:
        raise HTTPException(404, f"Картку {card_id} не знайдено") from e
    except httpx.HTTPError as e:
        raise HTTPException(502, "Джерело цін недоступне") from e


@app.post("/grade-advice", response_model=GradeAdviceResponse)
async def grade_advice(req: GradeAdviceRequest) -> GradeAdviceResponse:
    try:
        return grading.advise(req)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e

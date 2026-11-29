"""GET /metrics — метрики Prometheus. Захищено токеном (METRICS_TOKEN) або доступно лише поза продакшном."""

import hmac

from fastapi import APIRouter, Header, Response

from app.api.deps import SettingsDep
from app.core.errors import AuthenticationError, NotFoundError
from app.observability import metrics

router = APIRouter(tags=["service"])


@router.get("/metrics", include_in_schema=False)
async def prometheus_metrics(settings: SettingsDep, authorization: str | None = Header(default=None)) -> Response:
    if settings.metrics_token is not None:
        expected = f"Bearer {settings.metrics_token.get_secret_value()}"
        if not authorization or not hmac.compare_digest(authorization, expected):  # без витоку за часом
            raise AuthenticationError("metrics token invalid")
    elif not settings.metrics_public:
        raise NotFoundError("Не знайдено")
    body, content_type = metrics.render()
    return Response(content=body, media_type=content_type)

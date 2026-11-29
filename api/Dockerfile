# syntax=docker/dockerfile:1
# Багатоетапна збірка: залежності ставимо окремо, у фінальний образ іде лише потрібне.

FROM python:3.15-slim-bookworm AS deps
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN python -m venv /venv
COPY requirements.txt .
# --require-hashes: ставимо рівно ті пакети, що в lock-файлі (захист від підміни в ланцюгу постачання).
RUN /venv/bin/pip install --require-hashes -r requirements.txt

FROM python:3.15-slim-bookworm
ENV PATH="/venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000 \
    DATABASE_URL="sqlite+aiosqlite:////data/flux.db"
RUN useradd --create-home --uid 1000 app && mkdir /data && chown app /data
WORKDIR /srv
COPY --from=deps /venv /venv
COPY --chown=app alembic.ini ./
COPY --chown=app alembic ./alembic
COPY --chown=app app ./app
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ[\"PORT\"]}/health/live', timeout=4)"
# Міграції перед стартом: схема БД завжди відповідає коду.
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*' --no-access-log --timeout-graceful-shutdown 20"]

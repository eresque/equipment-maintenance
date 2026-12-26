FROM python:3.13-slim AS dependencies
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

FROM dependencies AS test
RUN pip install --no-cache-dir pytest==8.4.2 httpx==0.28.1 ruff==0.13.1
COPY docs/rest.md .
COPY backend/ .
COPY tests/fixtures/maintenance.json .
USER 10001
CMD ["sh","-ec","alembic upgrade head && python -m pytest -q -p no:cacheprovider"]

FROM dependencies AS base
COPY backend/ .
COPY tests/fixtures/maintenance.json .
USER 10001
CMD ["sh","-ec","alembic upgrade head && python -m seed && exec uvicorn main:app --host 0.0.0.0 --port 8000 --no-access-log"]

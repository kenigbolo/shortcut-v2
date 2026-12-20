FROM python:3.12-slim

WORKDIR /app

COPY apps/optimizer/pyproject.toml ./
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir "fastapi>=0.110" "uvicorn>=0.27" "pydantic>=2.6"

COPY apps/optimizer/app ./app

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

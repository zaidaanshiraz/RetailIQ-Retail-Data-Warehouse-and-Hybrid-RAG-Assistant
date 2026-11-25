FROM python:3.11-slim

WORKDIR /workspace

RUN apt-get update && apt-get install -y --no-install-recommends libpq-dev && rm -rf /var/lib/apt/lists/*

COPY etl/requirements.txt ./etl/requirements.txt
RUN pip install --no-cache-dir -r etl/requirements.txt

COPY etl/ ./etl/
COPY sql/ ./sql/
COPY data/raw/ ./data/raw/

CMD ["python", "etl/run_pipeline.py"]

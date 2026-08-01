FROM python:3.13-slim

RUN useradd --create-home --uid 10001 runner
WORKDIR /app
COPY runner.py /app/runner.py
RUN mkdir -p /data && chown -R runner:runner /app /data
USER runner

ENV PYTHONUNBUFFERED=1 STRATEGY_MODE=paper STRATEGY_STATE_PATH=/data/runner.sqlite3
VOLUME ["/data"]
CMD ["python", "/app/runner.py"]

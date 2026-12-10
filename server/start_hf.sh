#!/usr/bin/env bash
set -e
# Telegram poller now runs directly inside FastAPI lifespan (zero conflict!)
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-7860}"

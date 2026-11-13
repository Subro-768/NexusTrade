#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export NEXUSTRADE_MODE="${NEXUSTRADE_MODE:-off}"
export NEXUSTRADE_AI_ENABLED="${NEXUSTRADE_AI_ENABLED:-false}"
python -m uvicorn app.main:app --host 127.0.0.1 --port 8765

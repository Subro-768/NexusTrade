#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKEND_PID=""

backend_healthy() {
  python -c 'import urllib.request; urllib.request.urlopen("http://127.0.0.1:8765/health", timeout=1)' >/dev/null 2>&1
}

cleanup() {
  if [[ -n "$BACKEND_PID" ]] && kill -0 "$BACKEND_PID" 2>/dev/null; then
    kill -TERM "$BACKEND_PID" 2>/dev/null || true
    wait "$BACKEND_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

if ! backend_healthy; then
  (
    cd "$PROJECT_ROOT/server"
    export NEXUSTRADE_MODE="${NEXUSTRADE_MODE:-off}"
    export NEXUSTRADE_AI_ENABLED="${NEXUSTRADE_AI_ENABLED:-false}"
    exec python -m uvicorn app.main:app --host 127.0.0.1 --port 8765
  ) &
  BACKEND_PID=$!

  for _ in {1..30}; do
    if backend_healthy; then
      break
    fi
    if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
      echo "NexusTrade backend did not start; the desktop app will open in offline mode." >&2
      BACKEND_PID=""
      break
    fi
    sleep 1
  done
fi

cd "$PROJECT_ROOT/NEXUSTRADE"
npm run tauri dev

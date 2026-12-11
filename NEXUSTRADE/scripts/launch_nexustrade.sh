#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
APP_BINARY="$PROJECT_ROOT/NEXUSTRADE/src-tauri/target/release/nexustrade"
BACKEND_PID=""
APP_PID=""
PYTHON_BIN=""
STATE_DIR="${XDG_STATE_HOME:-${HOME}/.local/state}/nexustrade"
LOG_FILE="$STATE_DIR/backend.log"

notify() {
  if command -v notify-send >/dev/null 2>&1; then
    notify-send "NexusTrade" "$1" >/dev/null 2>&1 || true
  fi
}

if [[ ! -x "$APP_BINARY" ]]; then
  notify "The desktop build is missing. Build it from NEXUSTRADE with: npm run tauri build -- --no-bundle"
  exit 1
fi

if [[ -x "$PROJECT_ROOT/server/.venv/bin/python" ]]; then
  PYTHON_BIN="$PROJECT_ROOT/server/.venv/bin/python"
elif command -v python3 >/dev/null 2>&1; then
  PYTHON_BIN="$(command -v python3)"
elif command -v python >/dev/null 2>&1; then
  PYTHON_BIN="$(command -v python)"
fi

backend_healthy() {
  [[ -n "$PYTHON_BIN" ]] && "$PYTHON_BIN" -c 'import urllib.request; urllib.request.urlopen("http://127.0.0.1:8765/health", timeout=0.5)' >/dev/null 2>&1
}

cleanup_backend() {
  if [[ -n "$BACKEND_PID" ]] && kill -0 "$BACKEND_PID" 2>/dev/null; then
    kill -TERM "$BACKEND_PID" 2>/dev/null || true
    wait "$BACKEND_PID" 2>/dev/null || true
  fi
}
stop_app() {
  if [[ -n "$APP_PID" ]] && kill -0 "$APP_PID" 2>/dev/null; then
    kill -TERM "$APP_PID" 2>/dev/null || true
  fi
  exit 0
}
trap cleanup_backend EXIT
trap stop_app INT TERM

if ! backend_healthy; then
  if [[ -n "$PYTHON_BIN" ]]; then
    umask 077
    mkdir -p "$STATE_DIR"
    (
      cd "$PROJECT_ROOT/server"
      export NEXUSTRADE_MODE="${NEXUSTRADE_MODE:-off}"
      export NEXUSTRADE_AI_ENABLED="${NEXUSTRADE_AI_ENABLED:-false}"
      exec "$PYTHON_BIN" -m uvicorn app.main:app --host 127.0.0.1 --port 8765
    ) >>"$LOG_FILE" 2>&1 </dev/null &
    BACKEND_PID=$!
  else
    notify "Python was not found. NexusTrade is opening in offline mode."
  fi
fi

"$APP_BINARY" "$@" &
APP_PID=$!
wait "$APP_PID"

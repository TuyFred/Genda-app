#!/usr/bin/env bash
# Runs ON cPanel after files are synced (or after git pull).
# Safe for Node.js Selector apps: keeps .env, restarts via tmp/restart.txt
set -euo pipefail

APP_DIR="${1:-$HOME/Genda-app}"
cd "$APP_DIR"

echo "[GENDA] deploy in $APP_DIR"

# Never wipe live secrets
if [[ ! -f .env ]]; then
  echo "[GENDA] WARNING: .env missing — Node app may fail until .env is restored"
fi

# Install production deps when package.json changed
if [[ -f package.json ]]; then
  if command -v npm >/dev/null 2>&1; then
    echo "[GENDA] npm install --omit=dev"
    npm install --omit=dev --no-audit --no-fund
  else
    echo "[GENDA] npm not in PATH — run NPM Install in cPanel Node.js App UI"
  fi
fi

mkdir -p tmp
# cPanel / Passenger style restart
touch tmp/restart.txt
# Some hosts also watch this
if [[ -d ../tmp ]]; then touch ../tmp/restart.txt 2>/dev/null || true; fi

echo "[GENDA] restart signaled"
if [[ -f public/index.html ]]; then
  grep -o 'genda-build[^"]*' public/index.html 2>/dev/null | head -1 || true
fi
echo "[GENDA] done"

#!/usr/bin/env bash
set -euo pipefail

CORE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PATH="$HOME/.dotnet:$PATH"

if [ -d "$CORE_DIR/frontend" ] && [ ! -f "$CORE_DIR/backend/src/Saka.Core.Api/wwwroot/index.html" ]; then
  echo "Building SAKA Web UI..."
  (cd "$CORE_DIR/frontend" && npm install && npm run build)
  mkdir -p "$CORE_DIR/backend/src/Saka.Core.Api/wwwroot"
  cp -r "$CORE_DIR/frontend/dist/"* "$CORE_DIR/backend/src/Saka.Core.Api/wwwroot/"
fi

echo "Starting SAKA Core Web ERP on http://localhost:5080 ..."
cd "$CORE_DIR/backend"
exec dotnet run --project src/Saka.Core.Api --urls http://localhost:5080

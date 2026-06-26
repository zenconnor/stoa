#!/usr/bin/env bash
# Container entrypoint: ensure deps exist, then hand off to the Next.js dev
# server.
set -euo pipefail

cd /app

# Keep the named node_modules volume in sync with package.json. We stamp the
# volume with a hash of the manifests; if it differs (fresh volume, or a new
# dependency was added on the host) we (re)install. This avoids the classic
# "module not found" you get when the volume predates a newly-added package.
STAMP=web/node_modules/.stoa-deps-hash
WANT="$(cat web/package.json web/package-lock.json 2>/dev/null | sha1sum | cut -d' ' -f1)"
if [ ! -f "$STAMP" ] || [ "$(cat "$STAMP" 2>/dev/null)" != "$WANT" ]; then
  echo "[stoa] installing web dependencies (manifest changed or first boot)…"
  (cd web && npm install)
  echo "$WANT" > "$STAMP"
fi

echo "[stoa] starting Next.js dev server on http://localhost:3000"
cd web
# Use the raw next-dev script (not the auto-port launcher) so the container binds
# a deterministic 0.0.0.0:3000 to match the compose port mapping.
exec npm run dev:next -- --hostname 0.0.0.0 --port 3000

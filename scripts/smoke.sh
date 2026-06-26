#!/usr/bin/env bash
#
# Smoke test the *published artifact*, not just the source.
#
# Unit tests prove the code is correct; this proves the thing we actually ship
# installs from a tarball and boots on the host's Node/npm. This is the real
# cross-environment compatibility check — run it on every target (macOS arm64
# natively, then Linux images) to know `npx stoa-plugin` works there.
#
# Steps: pack dist-npm → install the tarball into a throwaway prefix → launch the
# CLI against a throwaway git repo → assert the localhost GUI serves HTTP 200.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST="$ROOT/dist-npm"

if [ ! -f "$DIST/package.json" ]; then
  echo "smoke: dist-npm/ is missing — run 'bash scripts/ci.sh build' first." >&2
  exit 1
fi

work="$(mktemp -d 2>/dev/null || mktemp -d -t stoa-smoke)"
srv_pid=""
cleanup() {
  [ -n "$srv_pid" ] && kill "$srv_pid" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

say() { printf '\033[1;36m[smoke]\033[0m %s\n' "$1"; }

# 1. Pack the publishable tarball exactly as `npm publish` would.
say "packing dist-npm/"
tgz="$DIST/$(cd "$DIST" && npm pack --silent)"

# 2. Install it into a clean prefix — no dev deps, no repo context.
say "installing the tarball into a clean prefix"
app="$work/app"
mkdir -p "$app"
( cd "$app" && npm init -y >/dev/null 2>&1 && npm install --no-audit --no-fund "$tgz" >/dev/null )

cli="$app/node_modules/stoa-plugin/bin/stoa.js"
[ -f "$cli" ] || { echo "smoke: installed CLI not found at $cli" >&2; exit 1; }

# 3a. The cheapest possible check: does the binary run on this Node at all?
say "stoa --version → $(node "$cli" --version)"

# 3b. The real check: boot the CLI against a throwaway repo and hit the GUI.
target="$work/repo"
mkdir -p "$target"
( cd "$target" && git init -q )

log="$work/stoa.log"
say "booting the CLI (no browser, no skill install)"
node "$cli" --no-open --no-skill "$target" >"$log" 2>&1 &
srv_pid=$!

# Discover the port the CLI bound to (it auto-picks a free one) from its output.
url=""
for _ in $(seq 1 100); do
  url="$(grep -oE 'http://127\.0\.0\.1:[0-9]+' "$log" | head -1 || true)"
  [ -n "$url" ] && break
  kill -0 "$srv_pid" 2>/dev/null || { echo "smoke: CLI exited early:"; cat "$log"; exit 1; }
  sleep 0.2
done
[ -n "$url" ] || { echo "smoke: never printed a localhost URL:"; cat "$log"; exit 1; }

# Poll the GUI until it serves (Next standalone cold start is ~1s).
ok=0
for _ in $(seq 1 100); do
  if curl -fsS -o /dev/null "$url/"; then ok=1; break; fi
  sleep 0.2
done
[ "$ok" = 1 ] || { echo "smoke: $url never served 200:"; cat "$log"; exit 1; }

say "PASS — $url served the GUI; CLI install+boot works on this environment."

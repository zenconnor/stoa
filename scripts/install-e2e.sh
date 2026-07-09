#!/usr/bin/env bash
#
# Fresh DOWNLOAD → INSTALL → RUN of the published-shaped package.
#
# smoke.sh installs a local .tgz by path; this instead exercises the *real user
# path*: publish the freshly-built dist-npm to a local npm registry, then
# `npm install stoa-plugin` FROM that registry into a clean HOME, and run
# `stoa init` + boot. That proves `npx stoa-plugin@latest` will install and run
# for a real user — catching a broken bin, files list, or startup before it ever
# reaches npm.
#
# Registry: set STOA_REGISTRY to an already-running registry (the ci/docker-compose
# `install` service points it at a Verdaccio sidecar — the reliable path). With it
# unset, a local Verdaccio is started via npx as a fallback for bare-host runs.
#
# Runs the install on a minimal, no-CVE image (ci/Dockerfile) so nothing touches
# your machine — see: docker compose -f ci/docker-compose.yml run --rm install

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST="$ROOT/dist-npm"

if [ ! -f "$DIST/package.json" ]; then
  echo "install-e2e: dist-npm/ is missing — run 'bash scripts/ci.sh build' first." >&2
  exit 1
fi

work="$(mktemp -d 2>/dev/null || mktemp -d -t stoa-inst)"
verd_pid=""
srv_pid=""
cleanup() {
  [ -n "$srv_pid" ] && kill "$srv_pid" 2>/dev/null || true
  [ -n "$verd_pid" ] && kill "$verd_pid" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

say() { printf '\033[1;36m[install-e2e]\033[0m %s\n' "$1"; }
ping_reg() { curl -fsS -o /dev/null "$1/-/ping" 2>/dev/null; }

REG="${STOA_REGISTRY:-http://localhost:4873}"

# Fallback for bare-host runs: bring up a local Verdaccio via npx (first run
# downloads it, so allow generous time). The compose path skips this — the
# sidecar registry is already up at STOA_REGISTRY.
if [ -z "${STOA_REGISTRY:-}" ]; then
  say "no STOA_REGISTRY set — starting a local verdaccio at $REG (first run downloads it)"
  npx --yes verdaccio@6 --config "$ROOT/ci/verdaccio.yaml" --listen 4873 >"$work/verdaccio.log" 2>&1 &
  verd_pid=$!
fi

say "waiting for the registry at $REG"
up=0
for _ in $(seq 1 400); do
  if ping_reg "$REG"; then up=1; break; fi
  [ -n "$verd_pid" ] && { kill -0 "$verd_pid" 2>/dev/null || { echo "install-e2e: verdaccio exited:"; cat "$work/verdaccio.log" 2>/dev/null; exit 1; }; }
  sleep 0.5
done
[ "$up" = 1 ] || { echo "install-e2e: registry never became ready at $REG"; cat "$work/verdaccio.log" 2>/dev/null; exit 1; }

# Isolate npm + npx entirely inside the throwaway dir (own HOME, cache, registry).
export HOME="$work/home"
mkdir -p "$HOME"
export npm_config_registry="$REG"
export npm_config_cache="$work/npm-cache"
reg_no_scheme="${REG#http://}"; reg_no_scheme="${reg_no_scheme#https://}"
printf '//%s/:_authToken=ci-install-e2e\nregistry=%s\n' "$reg_no_scheme" "$REG" > "$HOME/.npmrc"

pkg_name="$(node -p "require('$DIST/package.json').name")"
pkg_ver="$(node -p "require('$DIST/package.json').version")"

# 1. Publish the freshly-built package to the registry.
say "publishing $pkg_name@$pkg_ver → $REG"
( cd "$DIST" && npm publish --registry "$REG" )

# 2. The real user path: resolve + download from the registry.
say "npx sanity: npx $pkg_name@latest --version"
npx --yes "$pkg_name@latest" --version

say "global install (no agent present yet — expect the postinstall 'skill not installed' notice)"
npm install -g "$pkg_name@latest" --foreground-scripts >"$work/install.log" 2>&1 || { cat "$work/install.log"; exit 1; }
grep -q "no Claude Code or Codex detected" "$work/install.log" \
  || { echo "install-e2e: expected the 'no agent' postinstall notice; got:"; cat "$work/install.log"; exit 1; }
say "postinstall reported no agent → skill not installed ✓"
export PATH="$(npm prefix -g)/bin:$PATH" # ensure the freshly-linked bin resolves
say "stoa --version → $(stoa --version)"

# 3. Initial run: scaffold, then boot the GUI.
app="$work/app"
say "stoa init $app"
stoa init "$app"
[ -f "$app/architecture.md" ] || { echo "install-e2e: 'stoa init' did not scaffold architecture.md"; exit 1; }

# Simulate both agents being present so the on-run installer detects + installs them.
mkdir -p "$HOME/.claude" "$HOME/.codex"

say "booting: stoa <app> --no-open, asserting HTTP 200 + skill install (agents now present)"
log="$work/stoa.log"
stoa --no-open "$app" >"$log" 2>&1 &
srv_pid=$!

url=""
for _ in $(seq 1 150); do
  url="$(grep -oE 'http://127\.0\.0\.1:[0-9]+' "$log" | head -1 || true)"
  [ -n "$url" ] && break
  kill -0 "$srv_pid" 2>/dev/null || { echo "install-e2e: CLI exited early:"; cat "$log"; exit 1; }
  sleep 0.2
done
[ -n "$url" ] || { echo "install-e2e: never printed a localhost URL:"; cat "$log"; exit 1; }

ok=0
for _ in $(seq 1 150); do
  if curl -fsS -o /dev/null "$url/"; then ok=1; break; fi
  sleep 0.2
done
[ "$ok" = 1 ] || { echo "install-e2e: $url never served 200:"; cat "$log"; exit 1; }

# The initial run also installs the Stoa skill for supported coding agents.
[ -f "$HOME/.claude/skills/stoa/SKILL.md" ] || { echo "install-e2e: Claude Code skill was not installed"; exit 1; }
[ -f "$HOME/.agents/skills/stoa/SKILL.md" ] || { echo "install-e2e: Codex skill was not installed"; exit 1; }
say "installed the Stoa skill for Claude Code (~/.claude/skills) + Codex (~/.agents/skills)"

say "PASS — downloaded $pkg_name from a registry, installed globally, 'stoa init' scaffolded, 'stoa .' served $url, and skills installed for both agents."

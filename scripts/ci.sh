#!/usr/bin/env bash
#
# Thin-client CI dispatcher.
#
# This is the SINGLE entrypoint that both an AI agent (locally, in milliseconds)
# and the self-hosted GitHub Actions runner (on push) execute — so what passes
# on your machine is exactly what passes in CI. The workflow YAML does nothing
# but `bash scripts/ci.sh <stage>`; all real logic lives here, in version control.
#
#   bash scripts/ci.sh [stage]      (default stage: check)
#
# Stages:
#   lint        eslint via `next lint`
#   typecheck   tsc --noEmit over web/
#   unit        vitest — pure logic (parse, edges, graph, codeflow)
#   integration vitest — provider-access layer (cloudflare + supabase clients)
#   check       lint + typecheck + unit + integration  ← fast pre-commit loop (default)
#   audit       npm audit (prod deps, gate=critical) + npm audit signatures
#   build       assemble the publishable package (next build → dist-npm/)
#   smoke       pack dist-npm, install into a clean prefix, boot the CLI, assert 200
#   install     publish to a throwaway registry, `npm install stoa-plugin` from it,
#               then `stoa init` + boot  ← the real download→install→run user path
#   e2e         build + smoke + install  ← exercises the published npm artifact
#   all         check + audit + e2e      ← the full pipeline
#
# The tiers map 1:1 to the ephemeral CI containers in ci/docker-compose.yml.
#
# Portability: pure bash + npm only, no GNU-only flags, so it runs identically on
# macOS (the host runner) and Debian/Alpine Linux (Docker matrix). Keep it that way.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB="$ROOT/web"
cd "$ROOT"

bold() { printf '\033[1;36m[ci:%s]\033[0m %s\n' "$1" "$2"; }

# Install web deps once per invocation. --prefer-offline leans on the warm cache
# that a persistent self-hosted runner keeps between runs.
_deps_done=0
deps() {
  [ "$_deps_done" = 1 ] && return 0
  bold deps "npm ci (web) — node $(node -v), npm $(npm -v)"
  npm ci --prefix "$WEB" --prefer-offline --no-audit --no-fund
  _deps_done=1
}

stage_lint() {
  # The project ships no ESLint config yet, and `next lint` prompts interactively
  # to scaffold one (which would hang a runner). Skip cleanly until linting is
  # adopted; flip this on by adding web/.eslintrc.json + eslint-config-next.
  if ! ls "$WEB"/.eslintrc* >/dev/null 2>&1; then
    bold lint "skipped — no ESLint config in web/ (enable: add .eslintrc + eslint-config-next)"
    return 0
  fi
  deps
  bold lint "next lint"
  npm run --prefix "$WEB" lint
}

stage_typecheck() {
  deps
  bold typecheck "tsc --noEmit"
  ( cd "$WEB" && npx --no-install tsc --noEmit )
}

stage_unit() {
  deps
  bold unit "vitest — logic (everything except provider-access)"
  ( cd "$WEB" && npx --no-install vitest run --exclude '**/*-access.test.ts' )
}

stage_integration() {
  deps
  bold integration "vitest — provider access (cloudflare + supabase)"
  ( cd "$WEB" && npx --no-install vitest run access )
}

stage_audit() {
  deps
  # Gate on PRODUCTION deps only, at `critical`: dev-only tooling (vitest/esbuild)
  # is never bundled into the published tarball, and the residual high/moderate
  # Next.js advisories are Next-15-only fixes accepted under the localhost-only,
  # single-user threat model. Raise toward `high` once Next.js 15 lands.
  bold audit "npm audit — production deps (gate: critical)"
  ( cd "$WEB" && npm audit --omit=dev --audit-level=critical )
  # Supply-chain: verify every installed package (incl. transitive) is signed by
  # the registry — catches tampered/compromised tarballs before they run.
  bold audit "npm audit signatures — registry provenance of the full tree"
  ( cd "$WEB" && npm audit signatures )
}

stage_check() {
  stage_lint
  stage_typecheck
  stage_unit
  stage_integration
  bold check "PASS"
}

stage_build() {
  deps # `next build` needs web/node_modules — installs on a clean checkout (CI)
  bold build "assemble dist-npm (next build, standalone)"
  npm run --prefix "$ROOT" release
}

stage_smoke() {
  bash "$ROOT/scripts/smoke.sh"
}

stage_install() {
  # Real user path: publish the built package to a throwaway registry, then
  # `npm install stoa-plugin` from it + `stoa init` + boot (see install-e2e.sh).
  bash "$ROOT/scripts/install-e2e.sh"
}

stage_e2e() {
  stage_build
  stage_smoke
  stage_install
}

stage_all() {
  stage_check
  stage_audit
  stage_e2e
  bold all "PASS"
}

main() {
  local stage="${1:-check}"
  case "$stage" in
    lint|typecheck|unit|integration|audit|check|build|smoke|install|e2e|all) "stage_$stage" ;;
    *)
      echo "ci.sh: unknown stage '$stage'" >&2
      echo "stages: lint typecheck unit integration audit check build smoke install e2e all" >&2
      exit 2
      ;;
  esac
}

main "$@"

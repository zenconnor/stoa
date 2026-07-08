# Minimal, no-CVE Node runtime for the CI tiers, built on a Chainguard (Wolfi)
# base. Chainguard's images ship with zero known CVEs; the `-dev` tag adds apk +
# a shell so we can layer in the handful of tools scripts/ci.sh + smoke.sh shell
# out to (bash, git, curl) and run them unchanged.
#
# All real CI logic lives in scripts/ci.sh — this image only provides the runtime.
FROM cgr.dev/chainguard/node:latest-dev

# apk needs root; the base otherwise runs as the unprivileged `node` user.
USER root
RUN apk add --no-cache bash git curl
# git refuses to touch a repo owned by another uid (the bind-mounted host repo).
RUN git config --system --add safe.directory '*'

ENV NEXT_TELEMETRY_DISABLED=1 \
    CI=true

WORKDIR /work

# The base image's entrypoint is `node`; reset it so a compose `command:` runs the
# shell script directly (otherwise `bash scripts/ci.sh …` is handed to node).
ENTRYPOINT []

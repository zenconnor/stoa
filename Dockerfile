# Stoa — single local-dev container with a Node/npm runtime for the Next.js
# visualizer. (Contributor convenience only; end users just `npx stoa-plugin`.)
#
# The goal is a clean, self-contained environment so you never have to install
# Node or its toolchain on your Mac. Build it once, run it, and the app is live
# at http://localhost:3000.
#
#   docker compose up --build        # recommended
#   # or, without compose:
#   docker build -t stoa .
#   docker run --rm -it -p 3000:3000 -v "$PWD":/app stoa

FROM node:20-bookworm-slim

ENV NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=development

WORKDIR /app

# --- Node dependencies (cached layer) --------------------------------------
# Copy only the manifests first so `npm install` is cached unless they change.
COPY web/package.json web/package-lock.json* ./web/
RUN cd web && npm install

# --- Application source -----------------------------------------------------
# In dev you typically bind-mount the repo over this (see docker-compose.yml),
# so live edits on the host show up instantly. Copying here keeps the image
# runnable on its own too.
COPY . .

EXPOSE 3000

ENTRYPOINT ["/app/docker-entrypoint.sh"]

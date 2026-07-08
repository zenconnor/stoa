#!/usr/bin/env sh
# Fetch the elkjs browser bundle used by this prototype.
#
# elkjs is EPL-2.0, which is not GPL-compatible, so it is intentionally NOT
# vendored into this GPL-3.0 repo — it is fetched here at setup time and
# gitignored. Run this once before serving the prototype.
set -e
cd "$(dirname "$0")"

VERSION="0.9.3"
OUT="elk.bundled.js"

if [ -f "$OUT" ]; then
  echo "$OUT already present — nothing to do."
  exit 0
fi

for URL in \
  "https://cdn.jsdelivr.net/npm/elkjs@${VERSION}/lib/elk.bundled.js" \
  "https://unpkg.com/elkjs@${VERSION}/lib/elk.bundled.js"; do
  echo "Fetching $OUT from $URL"
  if curl -fsSL "$URL" -o "$OUT"; then
    echo "Done → $OUT ($(wc -c < "$OUT" | tr -d ' ') bytes)"
    exit 0
  fi
  echo "  …failed, trying next source"
done

echo "Could not download elkjs. Fallback:"
echo "  npm i elkjs@${VERSION} && cp node_modules/elkjs/lib/elk.bundled.js $OUT"
exit 1

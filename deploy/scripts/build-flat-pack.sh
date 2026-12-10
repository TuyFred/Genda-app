#!/usr/bin/env bash
# Build Expo web → flat Genda-app layout (public/genda-app.js + backend src)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
FRONTEND="$ROOT/frontend"
BACKEND="$ROOT/backend"
OUT_ARG="${1:-$ROOT/deploy/flat-pack}"
# Always absolute — script cds into frontend later
if [[ "$OUT_ARG" = /* ]]; then
  OUT="$OUT_ARG"
else
  OUT="$ROOT/$OUT_ARG"
fi
VER="${GENDA_API_VERSION:-1.5.29}"
STAMP="$(date +%Y%m%d-%H%M)"

echo "[GENDA] build flat pack $VER → $OUT"
rm -rf "$OUT"
mkdir -p "$OUT/src" "$OUT/public/fonts" "$OUT/public/images" "$OUT/public/assets" "$OUT/public/brand" "$OUT/public/css"
test -f "$BACKEND/app.js" || { echo "missing $BACKEND/app.js" >&2; exit 1; }

export EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-https://api.gnitafrica.com}"
export EXPO_PUBLIC_SOCKET_URL="${EXPO_PUBLIC_SOCKET_URL:-https://api.gnitafrica.com}"

cd "$FRONTEND"
npm ci
npx expo export --platform web

DIST="$FRONTEND/dist"
JS="$(find "$DIST/_expo/static/js/web" -name '*.js' | head -1)"
if [[ -z "$JS" ]]; then
  echo "No web JS bundle" >&2
  exit 1
fi

cp "$BACKEND/app.js" "$OUT/app.js"
cp "$BACKEND/package.json" "$OUT/package.json"
[[ -f "$BACKEND/package-lock.json" ]] && cp "$BACKEND/package-lock.json" "$OUT/package-lock.json"
cp -R "$BACKEND/src/." "$OUT/src/"
cp "$JS" "$OUT/public/genda-app.js"

# CSS
find "$DIST/_expo/static/css" -name '*.css' 2>/dev/null | while read -r f; do
  cp "$f" "$OUT/public/css/$(basename "$f")"
done

CSS_LINKS=""
for f in "$OUT"/public/css/*.css; do
  [[ -f "$f" ]] || continue
  CSS_LINKS+="    <link rel=\"stylesheet\" href=\"/css/$(basename "$f\")\" />"$'\n'
done

cat > "$OUT/public/index.html" <<EOF
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="X-UA-Compatible" content="IE=edge" />
    <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
    <meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate" />
    <title>GENDA</title>
    <meta name="theme-color" content="#061A45" />
    <meta name="genda-build" content="${VER}-web-${STAMP}" />
    <style id="expo-reset">
      html, body { height: 100%; }
      body { overflow: hidden; margin: 0; }
      #root { display: flex; height: 100%; flex: 1; }
    </style>
${CSS_LINKS}    <link rel="icon" href="/favicon.ico" />
  </head>
  <body>
    <noscript>You need to enable JavaScript to run this app.</noscript>
    <div id="root"></div>
    <script src="/genda-app.js?v=${VER}" defer></script>
  </body>
</html>
EOF

[[ -f "$DIST/favicon.ico" ]] && cp "$DIST/favicon.ico" "$OUT/public/favicon.ico"
[[ -f "$DIST/metadata.json" ]] && cp "$DIST/metadata.json" "$OUT/public/metadata.json"

find "$DIST" \( -name '*.ttf' -o -name '*.otf' -o -name '*.woff' -o -name '*.woff2' \) -type f | while read -r f; do
  cp "$f" "$OUT/public/fonts/$(basename "$f")"
done
find "$DIST" \( -name '*.png' -o -name '*.jpg' -o -name '*.jpeg' -o -name '*.webp' -o -name '*.gif' -o -name '*.svg' \) -type f | while read -r f; do
  cp "$f" "$OUT/public/images/$(basename "$f")"
done

[[ -d "$BACKEND/public/brand" ]] && cp -R "$BACKEND/public/brand/." "$OUT/public/brand/"
[[ -f "$BACKEND/public/qr.html" ]] && cp "$BACKEND/public/qr.html" "$OUT/public/qr.html"
[[ -f "$ROOT/deploy/web-htaccess.txt" ]] && cp "$ROOT/deploy/web-htaccess.txt" "$OUT/public/.htaccess"
[[ -f "$ROOT/deploy/scripts/cpanel-remote-deploy.sh" ]] && cp "$ROOT/deploy/scripts/cpanel-remote-deploy.sh" "$OUT/cpanel-remote-deploy.sh"

echo "[GENDA] flat pack ready: $OUT"

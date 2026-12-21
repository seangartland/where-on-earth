#!/bin/bash
# Deploy Where on Earth to Vercel production
# Usage: ./deploy.sh
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
DEPLOY_DIR="${DEPLOY_DIR:-/tmp/woe-deploy}"

# Regression guard: fail loudly if .vercelignore would exclude runtime files.
# (2026-10-09: unanchored `build/` in .vercelignore excluded vendor/three/build/,
# breaking production on every Git auto-deploy.)
IGNORED_RUNTIME=$(git -C "$SCRIPT_DIR" ls-files index.html src vendor 2>/dev/null | git -C "$SCRIPT_DIR" -c core.excludesFile=.vercelignore check-ignore --no-index --stdin 2>/dev/null | grep -v '\.bak' || true)
if [ -n "$IGNORED_RUNTIME" ]; then
  echo "❌ .vercelignore excludes runtime files:"
  echo "$IGNORED_RUNTIME"
  exit 1
fi

# Daily pins: record what production serves for every in-play date (plus the
# next), backfill any unpinned date from the earliest existing pin up to that
# window, and substitute dropped locations, then commit assets/daily-pins.json.
# Must run before the copy below so the committed pins ship. Fails closed if
# production cannot be read. See docs/daily-mechanism-rec-opus.md.
if [ "${DEPLOY_DRY_RUN:-}" != "1" ]; then
  echo "Pinning in-play daily games from production..."
  if ! node "$SCRIPT_DIR/scripts/pin-daily.mjs"; then
    echo "❌ Daily pin step failed; deploy aborted (today's game could change)."
    exit 1
  fi
fi

echo "Building deploy directory..."
rm -rf "$DEPLOY_DIR"
mkdir -p "$DEPLOY_DIR"

# Copy all required directories and files
cp -r "$SCRIPT_DIR/index.html" "$DEPLOY_DIR/"
cp "$SCRIPT_DIR/credits.html" "$DEPLOY_DIR/"
cp "$SCRIPT_DIR/satmap-trial.html" "$DEPLOY_DIR/"
# Copy preview mockups
# REMOVED: do not ship internal preview pages to prod
# cp "$SCRIPT_DIR"/preview-*.html "$DEPLOY_DIR/" 2>/dev/null || true
cp -r "$SCRIPT_DIR/src" "$DEPLOY_DIR/"
# Drop main.js/style.css backups (main.js.bak-*, main.js.backup-*)
rm -f "$DEPLOY_DIR"/src/*.bak* "$DEPLOY_DIR"/src/*.backup*
cp -r "$SCRIPT_DIR/vendor" "$DEPLOY_DIR/"
# Import map points to lib/<version>/ — copy vendor there too
LIB_VER=$(grep -o '"three": "./lib/[^"]*"' "$SCRIPT_DIR/index.html" | head -1 | sed 's/.*".\/lib\///;s/\/three.*//')
if [ -n "$LIB_VER" ]; then
  mkdir -p "$DEPLOY_DIR/lib/$LIB_VER"
  cp -r "$SCRIPT_DIR/vendor/"* "$DEPLOY_DIR/lib/$LIB_VER/"
fi
cp "$SCRIPT_DIR/vercel.json" "$DEPLOY_DIR/"
# Service worker: must live at the site root or /sw.js 404s and the tile cache never registers.
cp "$SCRIPT_DIR/sw.js" "$DEPLOY_DIR/"

# Copy assets but exclude backups and duplicates
mkdir -p "$DEPLOY_DIR/assets"
for f in "$SCRIPT_DIR"/assets/*; do
  base=$(basename "$f")
  # Skip backup files, duplicates, and dead files (not loaded by code).
  # image-audit/ and difficulty/ are offline QA/pipeline data (~43 MB), never fetched by the game.
  case "$base" in
    *.bak|*.pre-*|world.geo.json|world-10m.geo.json|image-audit|difficulty) continue ;;
  esac
  cp -r "$f" "$DEPLOY_DIR/assets/"
done

# Content-based versioning: only changed files get new URLs
# This ensures browsers cache unchanged files across deploys
version_file() {
  sha256sum "$1" | cut -c1-12
}

# Version asset JSON URLs by content hash. The asset manifest can live in any
# module under src/ (e.g. src/globe/surface.js), not just main.js, so apply
# both seds to every .js file under src/, recursively.
mapfile -t DEPLOY_JS_FILES < <(find "$DEPLOY_DIR/src" -name '*.js')
for json_file in "$DEPLOY_DIR"/assets/*.json; do
  [ -f "$json_file" ] || continue
  base=$(basename "$json_file")
  hash=$(version_file "$json_file")
  size=$(stat -c %s "$json_file")
  for js_file in "${DEPLOY_JS_FILES[@]}"; do
    # Replace: assets/<base> or assets/<base>?v=xxx
    sed -i -E "s|(assets/$base)(\?v=[^\"']*)?|\1?v=$hash|g" "$js_file"
    # Restamp the loader's decoded-size denominator (LOAD manifest) so the
    # progress bar never drifts after an asset rebuild
    sed -i -E "s|(url: 'assets/$base\?v=$hash', size: )[0-9]+|\1$size|" "$js_file"
  done
done
echo "Asset versions: content-based (unchanged files keep cached URLs)"

# Version every src/ module's relative import URLs by content hash. Must run
# after the asset loop (it rewrites main.js) and before main.js is hashed
# below, so the entry's hash covers its submodules' versions.
node "$SCRIPT_DIR/scripts/version-modules.mjs" "$DEPLOY_DIR/src"

# Version main.js and every src/styles/*.css by content hash. Must run AFTER
# the asset loop: that rewrites main.js, and hashing it first would let an
# asset-only change ship under the old immutable main.js URL (stale assets forever).
MAIN_JS_HASH=$(version_file "$DEPLOY_DIR/src/main.js")
sed -i -E "s|main\.js\?v=[^\"]*|main.js?v=$MAIN_JS_HASH|g" "$DEPLOY_DIR/index.html"
for css_file in "$DEPLOY_DIR"/src/styles/*.css; do
  base=$(basename "$css_file")
  hash=$(version_file "$css_file")
  sed -i -E "s|styles/$base\?v=[^\"]*|styles/$base?v=$hash|g" "$DEPLOY_DIR/index.html"
done

# Stamp app-version for cache-buster (content-based: only changes when HTML changes)
# Hash the HTML after asset versioning but before stamping (exclude the version meta itself)
DEPLOY_VERSION=$(grep -v 'name="app-version"' "$DEPLOY_DIR/index.html" | sha256sum | cut -c1-12)
sed -i -E "s|<meta name=\"app-version\" content=\"[^\"]*\"|<meta name=\"app-version\" content=\"$DEPLOY_VERSION\"|" "$DEPLOY_DIR/index.html"
echo -n "$DEPLOY_VERSION" > "$DEPLOY_DIR/assets/version.txt"

# A build id covers the versioned HTML entry and every shipped source module.
# It is stamped into the page and version.json after the module URL rewrite.
BUILD_ID=$({
  grep -v -E 'name="(app-version|app-build)"' "$DEPLOY_DIR/index.html"
  find "$DEPLOY_DIR/src" -type f -print0 | sort -z | xargs -0 sha256sum
  sha256sum "$DEPLOY_DIR/sw.js"
} | sha256sum | cut -c1-12)
sed -i -E "s|<meta name=\"app-build\" content=\"[^\"]*\" ?/?>|<meta name=\"app-build\" content=\"$BUILD_ID\" />|" "$DEPLOY_DIR/index.html"
printf '{ "build": "%s" }\n' "$BUILD_ID" > "$DEPLOY_DIR/version.json"
echo "Build id: $BUILD_ID"

if [ "${DEPLOY_DRY_RUN:-}" = "1" ]; then
  echo "Dry run complete: $DEPLOY_DIR"
  exit 0
fi


# Optional files if they exist
# REMOVED: do not ship internal review tool to prod
# [ -f "$SCRIPT_DIR/review-locations.html" ] && cp "$SCRIPT_DIR/review-locations.html" "$DEPLOY_DIR/"

echo "Deploying to Vercel..."
DEPLOY_OUTPUT=$(python3 ~/workspace/skills/vercel/bin/vercel-api deploy prj_gqXXakaMlcpXFkZIOp792miGxtv5 "$DEPLOY_DIR" --target production 2>&1) || true

# Every step below binds to the deployment this run created, parsed from
# the deploy output itself. The old script polled the LATEST deployment
# instead, so a failed deploy could alias the previous build, pass the
# old verify checks against it, and still print success.
DEPLOY_ID=$(printf '%s' "$DEPLOY_OUTPUT" | python3 -c "
import json,sys
raw = sys.stdin.read()
starts = [i for i,ch in enumerate(raw) if ch == '{' and (i == 0 or raw[i-1] == '\n')]
found = ''
for st in reversed(starts):
    try:
        d = json.loads(raw[st:])
        found = d.get('payload', {}).get('id', '')
        break
    except Exception:
        continue
print(found)
")
UPLOADED_COUNT=$(printf '%s\n' "$DEPLOY_OUTPUT" | grep -c '^uploaded ' || true)
echo "Files uploaded this deploy: $UPLOADED_COUNT"
if [ -z "$DEPLOY_ID" ]; then
    echo "Deploy step returned no deployment id; aborting before any alias. Full deploy output:"
    echo "$DEPLOY_OUTPUT"
    exit 1
fi
echo "Deploy created: $DEPLOY_ID"

echo "Waiting for deployment $DEPLOY_ID to be ready..."
STATE=""
for i in $(seq 1 40); do
    STATE=$(python3 ~/workspace/skills/vercel/bin/vercel-api raw GET "/v13/deployments/$DEPLOY_ID" 2>&1 | python3 -c "
import json,sys
try:
    d = json.load(sys.stdin)
    print(d.get('payload', {}).get('readyState', ''))
except Exception:
    print('')
")
    case "$STATE" in
        READY) break ;;
        ERROR|CANCELED) echo "Deployment $DEPLOY_ID ended in state $STATE"; exit 1 ;;
    esac
    sleep 10
done
echo "Deployment $DEPLOY_ID: $STATE"
if [ "$STATE" != "READY" ]; then
    echo "Deployment $DEPLOY_ID not READY after polling (last state: $STATE)"
    exit 1
fi

echo "Assigning alias..."
echo '{"alias":"where-on-earth-game.vercel.app"}' > /tmp/woe-alias.json
python3 ~/workspace/skills/vercel/bin/vercel-api raw POST "/v2/deployments/$DEPLOY_ID/aliases" /tmp/woe-alias.json 2>&1 | python3 -c "
import json,sys
d = json.load(sys.stdin)
print('Alias status:', d.get('status'))
"

echo "Verifying..."
sleep 3
VENDOR_PATH=$(grep -o "\./lib/[^\"]*/three/build/three.module.js" "$SCRIPT_DIR/index.html" | head -1 | sed "s|^\.||")
VENDOR_CODE=$(curl -s -o /dev/null -w "%{http_code}" "https://where-on-earth-game.vercel.app${VENDOR_PATH:-/vendor/three/build/three.module.js}")
LOC_COUNT=$(curl -s "https://where-on-earth-game.vercel.app/assets/locations.json" 2>/dev/null | python3 -c "import json,sys; print(len(json.load(sys.stdin)))" 2>/dev/null || echo "?")
EXPECTED_COUNT=$(python3 -c "import json; print(len(json.load(open('$SCRIPT_DIR/assets/locations.json'))))")
SERVED_VERSION=$(curl -s "https://where-on-earth-game.vercel.app/assets/version.txt")
echo "Vendor (three.js): $VENDOR_CODE"
echo "Locations: $LOC_COUNT (expected $EXPECTED_COUNT)"
echo "Version: $SERVED_VERSION (expected $DEPLOY_VERSION)"

if [ "$VENDOR_CODE" = "200" ] && [ "$LOC_COUNT" = "$EXPECTED_COUNT" ] && [ "$SERVED_VERSION" = "$DEPLOY_VERSION" ]; then
    echo "Deploy successful: $DEPLOY_ID"
else
    echo "Deploy verification failed for $DEPLOY_ID - check manually"
    exit 1
fi

#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist/safari"
OUT_DIR="$ROOT_DIR/xcode"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "Safari Web Extension conversion requires macOS with Xcode installed." >&2
  exit 1
fi

if ! command -v xcrun >/dev/null 2>&1; then
  echo "xcrun not found. Install Xcode Command Line Tools first." >&2
  exit 1
fi

if [[ ! -f "$DIST_DIR/manifest.json" ]]; then
  echo "Building dist/safari first..."
  (cd "$ROOT_DIR" && npm run build:safari)
fi

mkdir -p "$OUT_DIR"
xcrun safari-web-extension-converter "$DIST_DIR" \
  --project-location "$OUT_DIR" \
  --app-name "Epizen Clipper" \
  --bundle-identifier "app.epizen.clipper" \
  --macos-only \
  --no-open \
  --force

echo ""
echo "Safari Xcode project created in: $OUT_DIR/Epizen Clipper"
echo "Open it in Xcode, build & run, then enable Epizen Clipper in Safari -> Settings -> Extensions."

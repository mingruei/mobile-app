#!/usr/bin/env bash
# Restore android/keystore.properties after prebuild (android/ is regenerated).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/android/keystore.properties"

if [[ -f "$DEST" ]]; then
  exit 0
fi

if [[ ! -d "$ROOT/android" ]]; then
  echo "android/ not found — run expo prebuild --platform android first." >&2
  exit 1
fi

CANDIDATES=(
  "${TRAVEL_PLAN_KEYSTORE_PROPERTIES:-}"
  "$HOME/keystore.properties"
  "$ROOT/keystore.properties"
)

for src in "${CANDIDATES[@]}"; do
  if [[ -n "$src" && -f "$src" ]]; then
    cp "$src" "$DEST"
    echo "Restored android/keystore.properties from $src"
    exit 0
  fi
done

echo "Missing android/keystore.properties for release signing." >&2
echo "Copy android-keystore.properties.example → android/keystore.properties" >&2
echo "or place a keystore.properties at \$HOME/keystore.properties." >&2
exit 1

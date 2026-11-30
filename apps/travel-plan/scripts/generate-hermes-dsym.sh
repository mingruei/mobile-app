#!/bin/sh
# Copy the official Hermes framework dSYM into the archive's dSYM folder.
# Prebuilt hermesvm has no recoverable DWARF for dsymutil; App Store needs the
# matching UUID from Maven (see RN release notes: hermes-framework-dSYM-release).
set -e

case "${CONFIGURATION}" in
  *Release*|*Profile*) ;;
  *)
    echo "Skipping Hermes dSYM for ${CONFIGURATION}"
    exit 0
    ;;
esac

case "${PLATFORM_NAME}" in
  iphoneos) ;;
  *)
    echo "Skipping Hermes dSYM on ${PLATFORM_NAME}"
    exit 0
    ;;
esac

if [ -z "${DWARF_DSYM_FOLDER_PATH:-}" ]; then
  echo "error: DWARF_DSYM_FOLDER_PATH is unset; enable dwarf-with-dsym for Release." >&2
  exit 1
fi

if [ -z "${PODS_ROOT:-}" ]; then
  echo "error: PODS_ROOT is unset." >&2
  exit 1
fi

resolve_hermes_version() {
  # Prefer the engine tarball (not the *-hermes-framework-dSYM-* cache we download).
  ARTIFACT="$(ls -1 "${PODS_ROOT}/hermes-engine-artifacts"/hermes-ios-*-release.tar.gz 2>/dev/null | grep -v 'dSYM' | head -n 1 || true)"
  if [ -n "$ARTIFACT" ]; then
    BASENAME="$(basename "$ARTIFACT")"
    # hermes-ios-260318099.0.5-release.tar.gz
    echo "$BASENAME" | sed -E 's/^hermes-ios-([0-9.]+)-release\.tar\.gz$/\1/'
    return 0
  fi
  PODSPEC="${PODS_ROOT}/Local Podspecs/hermes-engine.podspec.json"
  if [ -f "$PODSPEC" ]; then
    /usr/bin/python3 -c "import json,re; u=json.load(open('$PODSPEC')).get('source',{}).get('http',''); m=re.search(r'hermes-ios/([0-9.]+)/', u); print(m.group(1) if m else json.load(open('$PODSPEC')).get('version',''))" 2>/dev/null || true
  fi
}

HERMES_VERSION="$(resolve_hermes_version)"
if [ -z "$HERMES_VERSION" ]; then
  echo "error: could not resolve hermes-ios version from Pods." >&2
  exit 1
fi

DSYM_NAME="hermesvm.framework.dSYM"
DSYM_OUTPUT="${DWARF_DSYM_FOLDER_PATH}/${DSYM_NAME}"
CACHE_DIR="${PODS_ROOT}/hermes-engine-artifacts"
TARBALL="${CACHE_DIR}/hermes-ios-${HERMES_VERSION}-hermes-framework-dSYM-release.tar.gz"
EXTRACT_DIR="${CACHE_DIR}/hermes-framework-dSYM-release-${HERMES_VERSION}"
MAVEN_URL="https://repo1.maven.org/maven2/com/facebook/hermes/hermes-ios/${HERMES_VERSION}/hermes-ios-${HERMES_VERSION}-hermes-framework-dSYM-release.tar.gz"

mkdir -p "$CACHE_DIR"

if [ ! -f "$TARBALL" ]; then
  echo "Downloading Hermes dSYM ${HERMES_VERSION}…"
  curl -fL --retry 3 --retry-delay 2 -o "${TARBALL}.partial" "$MAVEN_URL"
  mv "${TARBALL}.partial" "$TARBALL"
fi

if [ ! -d "${EXTRACT_DIR}/iphoneos/${DSYM_NAME}" ]; then
  rm -rf "$EXTRACT_DIR"
  mkdir -p "$EXTRACT_DIR"
  tar -xzf "$TARBALL" -C "$EXTRACT_DIR"
fi

SRC_DSYM="${EXTRACT_DIR}/iphoneos/${DSYM_NAME}"
if [ ! -d "$SRC_DSYM" ]; then
  echo "error: iphoneos/${DSYM_NAME} missing from ${TARBALL}" >&2
  exit 1
fi

rm -rf "$DSYM_OUTPUT"
mkdir -p "$DWARF_DSYM_FOLDER_PATH"
cp -R "$SRC_DSYM" "$DSYM_OUTPUT"
echo "Installed Hermes dSYM → ${DSYM_OUTPUT}"
dwarfdump -u "$DSYM_OUTPUT" || true

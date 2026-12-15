#!/bin/bash
# Download Maven dSYMs for RN 0.81 prebuilt frameworks and place them next to
# each xcframework slice so Archive / Upload Symbols can find matching UUIDs.
set -euo pipefail

PODS_ROOT="${1:-${PODS_ROOT:-}}"
CONFIGURATION="${2:-Release}"
if [ -z "$PODS_ROOT" ]; then
  echo "usage: ios-install-prebuilt-dsyms.sh <PODS_ROOT> [Debug|Release]" >&2
  exit 1
fi

CONFIG_LOWER="$(printf '%s' "$CONFIGURATION" | tr '[:upper:]' '[:lower:]')"
if [ "$CONFIG_LOWER" != "debug" ] && [ "$CONFIG_LOWER" != "release" ]; then
  CONFIG_LOWER="release"
fi

VERSION=""
for candidate in \
  "${PODS_ROOT}/../node_modules/react-native/package.json" \
  "${PODS_ROOT}/../../node_modules/react-native/package.json" \
  "${PODS_ROOT}/../../../node_modules/react-native/package.json" \
  "${PODS_ROOT}/../../../../node_modules/react-native/package.json"
do
  if [ -f "$candidate" ]; then
    VERSION="$(node -p "require('${candidate}').version")"
    break
  fi
done
if [ -z "$VERSION" ]; then
  VERSION="$(cd "${PODS_ROOT}/.." && node --print "require('react-native/package.json').version" 2>/dev/null || true)"
fi
if [ -z "$VERSION" ]; then
  echo "warning: react-native version not found; skip prebuilt dSYMs"
  exit 0
fi

ARTIFACTS_DIR="${PODS_ROOT}/ReactNativeCore-artifacts"
mkdir -p "$ARTIFACTS_DIR"
BASE_URL="https://repo1.maven.org/maven2/com/facebook/react/react-native-artifacts/${VERSION}"

download_and_extract() {
  local name="$1"
  local url="${BASE_URL}/react-native-artifacts-${VERSION}-${name}.tar.gz"
  local dest="${ARTIFACTS_DIR}/${name}.tar.gz"
  local out_dir="${ARTIFACTS_DIR}/${name}"

  if [ ! -f "$dest" ]; then
    echo "Downloading ${name} dSYMs..."
    curl -fsSL "$url" -o "${dest}.tmp"
    mv "${dest}.tmp" "$dest"
  fi
  rm -rf "$out_dir"
  mkdir -p "$out_dir"
  tar -xzf "$dest" -C "$out_dir"
}

install_slice_dsym() {
  local dsym_src="$1"
  local slice_dir="$2"
  local framework_name="$3"
  if [ ! -d "$dsym_src" ] || [ ! -d "$slice_dir/${framework_name}.framework" ]; then
    return 0
  fi
  rsync -a --delete "$dsym_src" "$slice_dir/"
  mkdir -p "$slice_dir/${framework_name}.framework/dSYMs"
  rsync -a --delete "$dsym_src" "$slice_dir/${framework_name}.framework/dSYMs/"
}

# React-Core
download_and_extract "reactnative-core-dSYM-${CONFIG_LOWER}"
REACT_XC="${PODS_ROOT}/React-Core-prebuilt/React.xcframework"
REACT_DSYM_ROOT="${ARTIFACTS_DIR}/reactnative-core-dSYM-${CONFIG_LOWER}"
if [ -d "$REACT_XC" ]; then
  for slice in ios-arm64 ios-arm64_x86_64-simulator ios-arm64_x86_64-maccatalyst; do
    install_slice_dsym \
      "${REACT_DSYM_ROOT}/${slice}/React.framework.dSYM" \
      "${REACT_XC}/${slice}" \
      "React"
  done
  echo "Installed React.framework dSYMs (${CONFIG_LOWER})"
fi

# ReactNativeDependencies
download_and_extract "reactnative-dependencies-dSYM-${CONFIG_LOWER}"
RND_XC="${PODS_ROOT}/ReactNativeDependencies/framework/packages/react-native/ReactNativeDependencies.xcframework"
RND_DSYM_ROOT="${ARTIFACTS_DIR}/reactnative-dependencies-dSYM-${CONFIG_LOWER}"
if [ -d "$RND_XC" ]; then
  for slice in ios-arm64 ios-arm64_x86_64-simulator ios-arm64_x86_64-maccatalyst; do
    install_slice_dsym \
      "${RND_DSYM_ROOT}/${slice}/ReactNativeDependencies.framework.dSYM" \
      "${RND_XC}/${slice}" \
      "ReactNativeDependencies"
  done
  echo "Installed ReactNativeDependencies.framework dSYMs (${CONFIG_LOWER})"
fi

# hermes (Maven uses iphoneos/iphonesimulator folder names)
download_and_extract "hermes-framework-dSYM-${CONFIG_LOWER}"
HERMES_XC="${PODS_ROOT}/hermes-engine/destroot/Library/Frameworks/universal/hermes.xcframework"
HERMES_DSYM_ROOT="${ARTIFACTS_DIR}/hermes-framework-dSYM-${CONFIG_LOWER}"
if [ -d "$HERMES_XC" ]; then
  install_slice_dsym \
    "${HERMES_DSYM_ROOT}/iphoneos/hermes.framework.dSYM" \
    "${HERMES_XC}/ios-arm64" \
    "hermes"
  install_slice_dsym \
    "${HERMES_DSYM_ROOT}/iphonesimulator/hermes.framework.dSYM" \
    "${HERMES_XC}/ios-arm64_x86_64-simulator" \
    "hermes"
  install_slice_dsym \
    "${HERMES_DSYM_ROOT}/catalyst/hermes.framework.dSYM" \
    "${HERMES_XC}/ios-arm64_x86_64-maccatalyst" \
    "hermes"
  echo "Installed hermes.framework dSYMs (${CONFIG_LOWER})"
fi

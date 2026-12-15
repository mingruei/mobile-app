const fs = require('fs');
const path = require('path');
const { withDangerousMod, withXcodeProject } = require('@expo/config-plugins');

const PHASE_NAME = '[AudioFlow] Ensure React Native prebuilt matches configuration';

// Keep this as one logical script; addBuildPhase serializes escapes for pbxproj.
const SCRIPT = `set -euo pipefail
if [ -z "\${PODS_ROOT:-}" ]; then
  exit 0
fi

RN_PATH=""
if [ -f "\${SRCROOT}/../node_modules/react-native/package.json" ]; then
  RN_PATH="\${SRCROOT}/../node_modules/react-native"
elif [ -f "\${SRCROOT}/../../node_modules/react-native/package.json" ]; then
  RN_PATH="\${SRCROOT}/../../node_modules/react-native"
fi
if [ -z "\$RN_PATH" ]; then
  echo "warning: react-native not found; skip prebuilt sync"
  exit 0
fi

CONFIG="Release"
if [ "\${CONFIGURATION:-}" = "Debug" ]; then
  CONFIG="Debug"
fi
if echo "\${GCC_PREPROCESSOR_DEFINITIONS:-}" | grep -q "DEBUG=1"; then
  CONFIG="Debug"
fi

VERSION="$(node -p "require('\$RN_PATH/package.json').version")"
cd "\${PODS_ROOT}"
node "\$RN_PATH/scripts/replace-rncore-version.js" -c "\$CONFIG" -r "\$VERSION" -p "\${PODS_ROOT}"

DEPS_SCRIPT="\$RN_PATH/third-party-podspecs/replace_dependencies_version.js"
if [ -f "\$DEPS_SCRIPT" ]; then
  node "\$DEPS_SCRIPT" -c "\$CONFIG" -r "\$VERSION" -p "\${PODS_ROOT}" || true
fi

# replace-rncore wipes React-Core-prebuilt; reinstall Maven dSYMs afterward.
DSYM_SCRIPT=""
if [ -f "\${SRCROOT}/../scripts/ios-install-prebuilt-dsyms.sh" ]; then
  DSYM_SCRIPT="\${SRCROOT}/../scripts/ios-install-prebuilt-dsyms.sh"
elif [ -f "\${SRCROOT}/../../apps/my-podcast/scripts/ios-install-prebuilt-dsyms.sh" ]; then
  DSYM_SCRIPT="\${SRCROOT}/../../apps/my-podcast/scripts/ios-install-prebuilt-dsyms.sh"
fi
if [ -n "\$DSYM_SCRIPT" ]; then
  /bin/bash "\$DSYM_SCRIPT" "\${PODS_ROOT}" "\$CONFIG" || echo "warning: prebuilt dSYM install failed"
fi

REACT_SLICE="\${PODS_ROOT}/React-Core-prebuilt/React.xcframework/ios-arm64"
if echo "\${PLATFORM_NAME:-}" | grep -q "simulator"; then
  REACT_SLICE="\${PODS_ROOT}/React-Core-prebuilt/React.xcframework/ios-arm64_x86_64-simulator"
fi
REACT_FW="\${REACT_SLICE}/React.framework"
if [ ! -f "\${REACT_FW}/Modules/module.modulemap" ]; then
  echo "error: React.framework modulemap missing after prebuilt sync (\${REACT_FW})" >&2
  exit 1
fi

# Materialize the CocoaPods XCFrameworkIntermediates copy before Swift compiles.
XC_DIR="\${PODS_XCFRAMEWORKS_BUILD_DIR:-}"
if [ -z "\$XC_DIR" ] && [ -n "\${PODS_CONFIGURATION_BUILD_DIR:-}" ]; then
  XC_DIR="\${PODS_CONFIGURATION_BUILD_DIR}/XCFrameworkIntermediates"
fi
if [ -n "\$XC_DIR" ]; then
  mkdir -p "\${XC_DIR}/React-Core-prebuilt"
  rsync -a --delete "\${REACT_FW}" "\${XC_DIR}/React-Core-prebuilt/"
  if [ -d "\${REACT_SLICE}/React.framework.dSYM" ]; then
    rsync -a --delete "\${REACT_SLICE}/React.framework.dSYM" "\${XC_DIR}/React-Core-prebuilt/"
  fi
fi

# Copy prebuilt framework dSYMs into the archive's dSYM folder for Upload Symbols.
if [ -n "\${DWARF_DSYM_FOLDER_PATH:-}" ]; then
  mkdir -p "\${DWARF_DSYM_FOLDER_PATH}"
  if [ -d "\${REACT_SLICE}/React.framework.dSYM" ]; then
    rsync -a "\${REACT_SLICE}/React.framework.dSYM" "\${DWARF_DSYM_FOLDER_PATH}/"
  fi
  HERMES_SLICE="\${PODS_ROOT}/hermes-engine/destroot/Library/Frameworks/universal/hermes.xcframework/ios-arm64"
  RND_SLICE="\${PODS_ROOT}/ReactNativeDependencies/framework/packages/react-native/ReactNativeDependencies.xcframework/ios-arm64"
  if echo "\${PLATFORM_NAME:-}" | grep -q "simulator"; then
    HERMES_SLICE="\${PODS_ROOT}/hermes-engine/destroot/Library/Frameworks/universal/hermes.xcframework/ios-arm64_x86_64-simulator"
    RND_SLICE="\${PODS_ROOT}/ReactNativeDependencies/framework/packages/react-native/ReactNativeDependencies.xcframework/ios-arm64_x86_64-simulator"
  fi
  if [ -d "\${HERMES_SLICE}/hermes.framework.dSYM" ]; then
    rsync -a "\${HERMES_SLICE}/hermes.framework.dSYM" "\${DWARF_DSYM_FOLDER_PATH}/"
  fi
  if [ -d "\${RND_SLICE}/ReactNativeDependencies.framework.dSYM" ]; then
    rsync -a "\${RND_SLICE}/ReactNativeDependencies.framework.dSYM" "\${DWARF_DSYM_FOLDER_PATH}/"
  fi
fi

# Archive (any DerivedData root, including OWC) expects pod modulemaps under
# BuildProductsPath with a generated *.Swift overlay. Recreate them here with
# absolute Swift-header paths for THIS build folder — do not point at the
# incomplete Target Support Files modulemaps.
if [ -n "\${PODS_CONFIGURATION_BUILD_DIR:-}" ]; then
  for pod in EXAV EXConstants Expo ExpoAsset ExpoFileSystem ExpoFont ExpoKeepAwake ExpoModulesCore WatchTransfer; do
    src="\${PODS_ROOT}/Target Support Files/\${pod}/\${pod}.modulemap"
    if [ ! -f "\$src" ]; then
      continue
    fi
    dst_dir="\${PODS_CONFIGURATION_BUILD_DIR}/\${pod}"
    dst="\${dst_dir}/\${pod}.modulemap"
    swift_h="\${dst_dir}/Swift Compatibility Header/\${pod}-Swift.h"
    mkdir -p "\$dst_dir"
    # Prefer CocoaPods' already-generated map when it already has a Swift overlay
    # whose header exists for this DerivedData path.
    if [ -f "\$dst" ] && grep -q "\${pod}\\.Swift" "\$dst" && [ -f "\$swift_h" ]; then
      if grep -q "\$swift_h" "\$dst"; then
        continue
      fi
    fi
    cp "\$src" "\$dst"
    if [ -f "\$swift_h" ]; then
      printf '\\nmodule %s.Swift {\\n  header "%s"\\n  requires objc\\n}\\n' "\$pod" "\$swift_h" >> "\$dst"
    fi
  done
fi
`;

function phaseNameMatches(phase) {
  if (!phase || typeof phase !== 'object' || typeof phase.name !== 'string') {
    return false;
  }
  return phase.name.replace(/^"|"$/g, '') === PHASE_NAME;
}

function movePhaseBeforeSources(project, target, phaseId) {
  const phases = target.buildPhases ?? [];
  const phaseIndex = phases.findIndex((ref) => ref.value === phaseId);
  if (phaseIndex < 0) {
    return;
  }
  const [phaseRef] = phases.splice(phaseIndex, 1);
  const sources = project.hash.project.objects.PBXSourcesBuildPhase ?? {};
  const compileIndex = phases.findIndex((ref) => sources[ref.value]);
  if (compileIndex >= 0) {
    phases.splice(compileIndex, 0, phaseRef);
  } else {
    phases.unshift(phaseRef);
  }
  target.buildPhases = phases;
}

function withDependencyOrderScheme(config) {
  // parallelizeBuildables=NO switches Xcode into manual target order. Archive
  // then only builds the 4 app targets and skips Pods, so Expo.modulemap is
  // missing under DerivedData (including /Volumes/OWC/...) and `import Expo`
  // fails. Keep dependency order so Pods-AudioFlow builds first.
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      const schemePath = path.join(
        config.modRequest.platformProjectRoot,
        'AudioFlow.xcodeproj/xcshareddata/xcschemes/AudioFlow.xcscheme',
      );
      if (!fs.existsSync(schemePath)) {
        return config;
      }
      const contents = fs.readFileSync(schemePath, 'utf8');
      const next = contents.replace(
        /parallelizeBuildables\s*=\s*"NO"/g,
        'parallelizeBuildables = "YES"',
      );
      if (next !== contents) {
        fs.writeFileSync(schemePath, next);
      }
      return config;
    },
  ]);
}

function withEnsureReactPrebuilt(config) {
  config = withDependencyOrderScheme(config);
  return withXcodeProject(config, (config) => {
    const project = config.modResults;
    const nativeTargets = project.hash.project.objects.PBXNativeTarget ?? {};
    const appTargetEntry = Object.entries(nativeTargets).find(
      ([key, target]) =>
        !key.endsWith('_comment') && target && target.name === 'AudioFlow',
    );
    if (!appTargetEntry) {
      throw new Error('Failed to find the AudioFlow target for React prebuilt sync.');
    }
    const [, target] = appTargetEntry;

    const buildPhases = project.hash.project.objects.PBXShellScriptBuildPhase ?? {};
    const existingEntries = Object.entries(buildPhases).filter(
      ([key, phase]) => !key.endsWith('_comment') && phaseNameMatches(phase),
    );

    // Remove any existing copies, then re-add via addBuildPhase so pbxproj
    // quoting stays valid (manual shellScript assignment corrupts newlines).
    for (const [dupId] of existingEntries) {
      delete buildPhases[dupId];
      delete buildPhases[`${dupId}_comment`];
    }
    target.buildPhases = (target.buildPhases ?? []).filter(
      (ref) => !existingEntries.some(([id]) => id === ref.value),
    );

    project.addBuildPhase([], 'PBXShellScriptBuildPhase', PHASE_NAME, target.uuid, {
      shellPath: '/bin/sh',
      shellScript: SCRIPT,
      runOnlyForDeploymentPostprocessing: 0,
      showEnvVarsInLog: 0,
    });

    const created = Object.entries(buildPhases).find(
      ([key, phase]) => !key.endsWith('_comment') && phaseNameMatches(phase),
    );
    if (created) {
      movePhaseBeforeSources(project, target, created[0]);
    }

    return config;
  });
}

module.exports = withEnsureReactPrebuilt;

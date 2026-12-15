const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const MARKER = '# Xcode 26 workaround: patch fmt to disable consteval';
const DEPLOYMENT_MARKER = '# Keep pod deployment targets aligned with the app';
const REACT_SLICE_MARKER =
  '# Archive-safe React.framework search paths: CocoaPods puts -F on the';
const OBJECT_VERSION_MARKER =
  '# Xcode 27: CocoaPods 1.16 cannot create a Pods project at objectVersion 70';
const MODULEMAP_REWRITE_MARKER = '# Archive-safe module maps';

const OBJECT_VERSION_PATCH = `${OBJECT_VERSION_MARKER}
require 'xcodeproj'
xcodeproj_versions = Xcodeproj::Constants::COMPATIBILITY_VERSION_BY_OBJECT_VERSION.dup
unless xcodeproj_versions.key?(70)
  xcodeproj_versions[70] = xcodeproj_versions[77] || 'Xcode 16.0'
  Xcodeproj::Constants.send(:remove_const, :COMPATIBILITY_VERSION_BY_OBJECT_VERSION)
  Xcodeproj::Constants.const_set(:COMPATIBILITY_VERSION_BY_OBJECT_VERSION, xcodeproj_versions.freeze)
end
`;

const DEPLOYMENT_PATCH = `
    ${DEPLOYMENT_MARKER}
    deployment_target = podfile_properties['ios.deploymentTarget'] || '16.0'
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |config|
        config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = deployment_target
      end
    end
    installer.pods_project.build_configurations.each do |config|
      config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = deployment_target
    end`;

const FMT_PATCH = `
    ${MARKER}
    fmt_base = File.join(installer.sandbox.root, 'fmt', 'include', 'fmt', 'base.h')
    if File.exist?(fmt_base)
      content = File.read(fmt_base)
      unless content.include?('Xcode 26 workaround')
        patched = content.gsub('#  define FMT_USE_CONSTEVAL 1', '#  define FMT_USE_CONSTEVAL 0')
        patched = patched.sub(
          '#elif defined(__cpp_consteval)',
          "#elif defined(__cpp_consteval)\\n// Xcode 26 workaround: disable consteval"
        )
        if patched != content
          File.chmod(0644, fmt_base)
          File.write(fmt_base, patched)
        end
      end
    end`;

const REACT_SLICE_PATCH = `
    ${REACT_SLICE_MARKER}
    # .xcframework parent and on XCFrameworkIntermediates. Swift \`import React\`
    # needs a directory that already contains React.framework; the intermediates
    # copy often is not ready when AudioFlow compiles during Archive.
    react_slice_ios = '\${PODS_ROOT}/React-Core-prebuilt/React.xcframework/ios-arm64'
    react_slice_sim = '\${PODS_ROOT}/React-Core-prebuilt/React.xcframework/ios-arm64_x86_64-simulator'
    rnd_slice_ios = '\${PODS_ROOT}/ReactNativeDependencies/framework/packages/react-native/ReactNativeDependencies.xcframework/ios-arm64'
    rnd_slice_sim = '\${PODS_ROOT}/ReactNativeDependencies/framework/packages/react-native/ReactNativeDependencies.xcframework/ios-arm64_x86_64-simulator'
    hermes_slice_ios = '\${PODS_ROOT}/hermes-engine/destroot/Library/Frameworks/universal/hermes.xcframework/ios-arm64'
    hermes_slice_sim = '\${PODS_ROOT}/hermes-engine/destroot/Library/Frameworks/universal/hermes.xcframework/ios-arm64_x86_64-simulator'
    ['Pods-AudioFlow.debug.xcconfig', 'Pods-AudioFlow.release.xcconfig'].each do |name|
      xcconfig_path = File.join(installer.sandbox.root, 'Target Support Files', 'Pods-AudioFlow', name)
      next unless File.exist?(xcconfig_path)
      contents = File.read(xcconfig_path)
      next if contents.include?('React.xcframework/ios-arm64')
      contents += "\\n// AudioFlow: stable prebuilt framework slices for Archive\\n"
      contents += "FRAMEWORK_SEARCH_PATHS[sdk=iphoneos*] = \\$(inherited) \\"#{react_slice_ios}\\" \\"#{rnd_slice_ios}\\" \\"#{hermes_slice_ios}\\"\\n"
      contents += "FRAMEWORK_SEARCH_PATHS[sdk=iphonesimulator*] = \\$(inherited) \\"#{react_slice_sim}\\" \\"#{rnd_slice_sim}\\" \\"#{hermes_slice_sim}\\"\\n"
      File.chmod(0644, xcconfig_path)
      File.write(xcconfig_path, contents)
    end`;

function withFmtXcode26Fix(config) {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      const podfilePath = path.join(config.modRequest.platformProjectRoot, 'Podfile');
      let contents = fs.readFileSync(podfilePath, 'utf8');

      let updated = contents;

      // Remove the earlier Archive modulemap rewrite if a previous plugin run
      // left it in the Podfile — it strips Expo*.Swift overlays and cascades
      // into "Cannot find type ExpoAppDelegate" / ExpoModulesProvider errors.
      if (updated.includes(MODULEMAP_REWRITE_MARKER)) {
        updated = updated.replace(
          /\n    # Archive-safe module maps[\s\S]*?File\.write\(xcconfig_path, patched\)\n    end\n/m,
          '\n',
        );
        updated = updated.replace(
          /\n    # Archive-safe module maps for the app target only\.[\s\S]*?File\.write\(xcconfig_path, patched\)\n    end\n/m,
          '\n',
        );
      }

      if (
        !updated.includes(MARKER) ||
        !updated.includes(DEPLOYMENT_MARKER) ||
        !updated.includes(REACT_SLICE_MARKER) ||
        !updated.includes(OBJECT_VERSION_MARKER) ||
        updated !== contents
      ) {
        if (!updated.includes(OBJECT_VERSION_MARKER)) {
          updated = updated.replace(
            'prepare_react_native_project!',
            `${OBJECT_VERSION_PATCH}\nprepare_react_native_project!`,
          );
        }
        if (!updated.includes(MARKER)) {
          updated = updated.replace(
            /(post_install do \|installer\|[\s\S]*?react_native_post_install\([\s\S]*?\)\n)/,
            `$1${FMT_PATCH}\n`,
          );
        }
        if (!updated.includes(DEPLOYMENT_MARKER)) {
          updated = updated.replace(
            /(post_install do \|installer\|[\s\S]*?react_native_post_install\([\s\S]*?\)\n)/,
            `$1${DEPLOYMENT_PATCH}\n`,
          );
        }
        if (!updated.includes(REACT_SLICE_MARKER)) {
          updated = updated.replace(
            /(post_install do \|installer\|[\s\S]*?react_native_post_install\([\s\S]*?\)\n)/,
            `$1${REACT_SLICE_PATCH}\n`,
          );
        }

        if (updated === contents && !contents.includes(REACT_SLICE_MARKER)) {
          throw new Error('Failed to insert Xcode deployment target workaround into Podfile.');
        }

        if (updated !== contents) {
          fs.writeFileSync(podfilePath, updated);
        }
      }

      return config;
    },
  ]);
}

module.exports = withFmtXcode26Fix;

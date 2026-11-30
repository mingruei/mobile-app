const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const MARKER = '# Xcode 26 workaround: patch fmt to disable consteval';
const DEPLOYMENT_MARKER = '# Xcode 27: supported IPHONEOS_DEPLOYMENT_TARGET range starts at 15.0';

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

const DEPLOYMENT_PATCH = `
    ${DEPLOYMENT_MARKER}
    min_ios = podfile_properties['ios.deploymentTarget'] || '15.0'
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |config|
        current = config.build_settings['IPHONEOS_DEPLOYMENT_TARGET']
        if current.nil? || current.to_f < 15.0
          config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = min_ios
        end
      end
    end`;

function insertAfterReactNativePostInstall(contents, patch) {
  const updated = contents.replace(
    /(post_install do \|installer\|[\s\S]*?react_native_post_install\([\s\S]*?\)\n)/,
    `$1${patch}\n`,
  );
  return updated === contents ? null : updated;
}

function withFmtXcode26Fix(config) {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      const podfilePath = path.join(config.modRequest.platformProjectRoot, 'Podfile');
      let contents = fs.readFileSync(podfilePath, 'utf8');
      let updated = contents;

      if (!updated.includes(MARKER)) {
        const next = insertAfterReactNativePostInstall(updated, FMT_PATCH);
        if (!next) {
          throw new Error('Failed to insert fmt Xcode 26 workaround into Podfile.');
        }
        updated = next;
      }

      if (!updated.includes(DEPLOYMENT_MARKER)) {
        // Append near the end of post_install so it runs after other target tweaks.
        const next = updated.replace(
          /(\n  end\nend\s*)$/,
          `\n${DEPLOYMENT_PATCH}\n  end\nend\n`,
        );
        if (next === updated) {
          const fallback = insertAfterReactNativePostInstall(updated, DEPLOYMENT_PATCH);
          if (!fallback) {
            throw new Error('Failed to insert iOS deployment target bump into Podfile.');
          }
          updated = fallback;
        } else {
          updated = next;
        }
      }

      if (updated !== contents) {
        fs.writeFileSync(podfilePath, updated);
      }

      return config;
    },
  ]);
}

module.exports = withFmtXcode26Fix;

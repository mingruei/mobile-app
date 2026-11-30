const { withDangerousMod, withXcodeProject } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const PHASE_NAME = 'Generate Hermes dSYM';
const PHASE_MARKER = 'generate-hermes-dsym.sh';
const PODFILE_MARKER = '# Move Generate Hermes dSYM after Embed Pods Frameworks';

const SHELL_SCRIPT = `"\${SRCROOT}/scripts/generate-hermes-dsym.sh"\n`;

const PODFILE_REORDER = `
    ${PODFILE_MARKER}
    begin
      require 'xcodeproj'
      app_project_path = Dir[File.join(__dir__, '*.xcodeproj')].first
      if app_project_path
        app_project = Xcodeproj::Project.open(app_project_path)
        app_project.targets.each do |target|
          next unless target.product_type == 'com.apple.product-type.application'
          phases = target.build_phases
          hermes_phase = phases.find do |phase|
            phase.respond_to?(:name) && phase.name == '${PHASE_NAME}'
          end
          embed_phase = phases.find do |phase|
            phase.display_name == '[CP] Embed Pods Frameworks'
          end
          next unless hermes_phase && embed_phase
          phases.delete(hermes_phase)
          embed_index = phases.index(embed_phase)
          phases.insert(embed_index + 1, hermes_phase) if embed_index
        end
        app_project.save
      end
    rescue => e
      Pod::UI.puts "Hermes dSYM phase reorder skipped: #{e}"
    end`;

function copyScript(projectRoot) {
  const scriptSource = path.join(projectRoot, 'scripts', 'generate-hermes-dsym.sh');
  const scriptTarget = path.join(projectRoot, 'ios', 'scripts', 'generate-hermes-dsym.sh');
  fs.mkdirSync(path.dirname(scriptTarget), { recursive: true });
  fs.copyFileSync(scriptSource, scriptTarget);
  fs.chmodSync(scriptTarget, 0o755);
}

function withHermesDsymPhase(config) {
  return withXcodeProject(config, (config) => {
    const project = config.modResults;
    copyScript(config.modRequest.projectRoot);

    const nativeTarget =
      project.getTarget('com.apple.product-type.application') ?? project.getFirstTarget();
    if (!nativeTarget?.uuid) {
      throw new Error('Could not find iOS application target for Hermes dSYM script.');
    }

    const buildPhases = project.hash.project.objects.PBXShellScriptBuildPhase ?? {};
    let existingKey = null;
    for (const [key, phase] of Object.entries(buildPhases)) {
      if (
        phase &&
        typeof phase === 'object' &&
        typeof phase.shellScript === 'string' &&
        phase.shellScript.includes(PHASE_MARKER)
      ) {
        existingKey = key;
        phase.shellScript = SHELL_SCRIPT;
        phase.shellPath = '/bin/sh';
        phase.name = PHASE_NAME;
        break;
      }
    }

    if (!existingKey) {
      project.addBuildPhase(
        [],
        'PBXShellScriptBuildPhase',
        PHASE_NAME,
        nativeTarget.uuid,
        {
          shellPath: '/bin/sh',
          shellScript: SHELL_SCRIPT,
        },
      );
    }

    return config;
  });
}

function withHermesDsymPodfileReorder(config) {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      const podfilePath = path.join(config.modRequest.platformProjectRoot, 'Podfile');
      if (!fs.existsSync(podfilePath)) {
        return config;
      }

      let contents = fs.readFileSync(podfilePath, 'utf8');
      if (contents.includes(PODFILE_MARKER)) {
        return config;
      }

      const replaced = contents.replace(
        /(\n  end\nend\s*)$/,
        `\n${PODFILE_REORDER}\n  end\nend\n`,
      );
      if (replaced === contents) {
        throw new Error('Failed to insert Hermes dSYM phase reorder into Podfile.');
      }
      fs.writeFileSync(podfilePath, replaced);
      return config;
    },
  ]);
}

function withHermesDsym(config) {
  config = withHermesDsymPhase(config);
  config = withHermesDsymPodfileReorder(config);
  return config;
}

module.exports = withHermesDsym;

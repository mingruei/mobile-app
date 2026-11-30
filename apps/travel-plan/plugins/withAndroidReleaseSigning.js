const { withAppBuildGradle } = require('@expo/config-plugins');

const MARKER = 'android-release-signing-from-keystore-properties';

/**
 * Loads android/keystore.properties for local release signing.
 * storeFile must be an absolute path (each machine keeps its own local file).
 */
const TOP_SNIPPET = `
// @generated begin ${MARKER}
def travelPlanKeystorePropertiesFile = rootProject.file("keystore.properties")
def travelPlanKeystoreProperties = new Properties()
if (travelPlanKeystorePropertiesFile.exists()) {
    travelPlanKeystorePropertiesFile.withInputStream { stream ->
        travelPlanKeystoreProperties.load(stream)
    }
}

def travelPlanResolveReleaseKeystoreFile = {
    if (!travelPlanKeystorePropertiesFile.exists()) {
        return null
    }

    def rawPath = (travelPlanKeystoreProperties["storeFile"] ?: "").toString().trim()
    if (rawPath.isEmpty()) {
        throw new GradleException("android/keystore.properties is missing storeFile")
    }
    if (rawPath.startsWith("~") || rawPath.contains("/~/")) {
        throw new GradleException(
            "storeFile must be an absolute path for this machine (do not use ~).\\n" +
            "Example: storeFile=/Users/you/upload-keystore.jks\\n" +
            "Got: \${rawPath}"
        )
    }

    def store = new File(rawPath)
    if (!store.isAbsolute()) {
        throw new GradleException(
            "storeFile must be an absolute path for this machine.\\n" +
            "Example: storeFile=/Users/you/upload-keystore.jks\\n" +
            "Got: \${rawPath}"
        )
    }
    if (!store.isFile()) {
        throw new GradleException("Release keystore not found: \${store.absolutePath}")
    }

    return store
}
// @generated end ${MARKER}
`;

const RELEASE_SIGNING_CONFIG_BLOCK = `
        release {
            def travelPlanStore = travelPlanResolveReleaseKeystoreFile()
            if (travelPlanStore == null) {
                throw new GradleException(
                    "Missing android/keystore.properties for release signing.\\n" +
                    "Copy android-keystore.properties.example → android/keystore.properties\\n" +
                    "and set storeFile to an absolute path on this machine."
                )
            }
            storeFile travelPlanStore
            storePassword travelPlanKeystoreProperties["storePassword"]
            keyAlias travelPlanKeystoreProperties["keyAlias"]
            keyPassword travelPlanKeystoreProperties["keyPassword"]
        }`;

function stripGeneratedBlocks(contents) {
  return contents
    .replace(
      /\n?\/\/ @generated begin android-release-signing-from-keystore-properties[\s\S]*?\/\/ @generated end android-release-signing-from-keystore-properties\n?/g,
      '\n',
    )
    .replace(
      /\n?\/\/ @generated begin android-release-signing-hooks[\s\S]*?\/\/ @generated end android-release-signing-hooks\n?/g,
      '\n',
    )
    .replace(
      /\n?\/\/ @generated begin release-signing-config[\s\S]*?\/\/ @generated end release-signing-config\n?/g,
      '\n',
    );
}

function preferReleaseSigningInBuildTypes(contents) {
  // Always use release signing for release builds. Missing keystore.properties
  // must fail loudly — silent debug fallback is rejected by Play Console.
  const releaseSigningLine = 'signingConfig signingConfigs.release';
  return contents
    .replace(
      /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s*=\s*\(travelPlanResolveReleaseKeystoreFile\(\)\s*!=\s*null\)\s*\?\s*signingConfigs\.release\s*:\s*signingConfigs\.debug/,
      `$1${releaseSigningLine}`,
    )
    .replace(
      /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s*=?\s*signingConfigs\.debug/,
      `$1${releaseSigningLine}`,
    )
    .replace(
      /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s*=\s*signingConfigs\.findByName\("release"\)\s*\?:?\s*signingConfigs\.debug/,
      `$1${releaseSigningLine}`,
    );
}

function injectTopSnippet(contents) {
  if (contents.includes(MARKER)) {
    return contents;
  }

  const androidIndex = contents.search(/\nandroid\s*\{/);
  if (androidIndex === -1) {
    return `${contents.trimEnd()}\n${TOP_SNIPPET}\n`;
  }

  return `${contents.slice(0, androidIndex)}\n${TOP_SNIPPET}${contents.slice(androidIndex)}`;
}

function replaceReleaseBlock(signingSection, replacementBlock) {
  const releaseStart = signingSection.search(/\brelease\s*\{/);
  if (releaseStart === -1) {
    return signingSection.replace(/(debug\s*\{[\s\S]*?\}\s*)/, `$1${replacementBlock}\n`);
  }

  const openBrace = signingSection.indexOf('{', releaseStart);
  let depth = 0;
  let end = openBrace;
  for (let i = openBrace; i < signingSection.length; i += 1) {
    const ch = signingSection[i];
    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }

  return `${signingSection.slice(0, releaseStart)}${replacementBlock}\n${signingSection.slice(end)}`;
}

function injectReleaseSigningConfig(contents) {
  const signingConfigsStart = contents.search(/\bsigningConfigs\s*\{/);
  if (signingConfigsStart === -1) {
    return contents;
  }

  const buildTypesStart = contents.indexOf('buildTypes', signingConfigsStart);
  const signingConfigsEnd = buildTypesStart === -1 ? contents.length : buildTypesStart;
  const signingSection = contents.slice(signingConfigsStart, signingConfigsEnd);
  const rest = contents.slice(signingConfigsEnd);

  if (signingSection.includes('travelPlanResolveReleaseKeystoreFile')) {
    return contents;
  }

  const updatedSection = replaceReleaseBlock(signingSection, RELEASE_SIGNING_CONFIG_BLOCK);

  return contents.slice(0, signingConfigsStart) + updatedSection + rest;
}

function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (config) => {
    if (config.modResults.language !== 'groovy') {
      return config;
    }

    let contents = stripGeneratedBlocks(config.modResults.contents);
    contents = preferReleaseSigningInBuildTypes(contents);
    contents = injectTopSnippet(contents);
    contents = injectReleaseSigningConfig(contents);

    config.modResults.contents = contents;
    return config;
  });
}

module.exports = withAndroidReleaseSigning;

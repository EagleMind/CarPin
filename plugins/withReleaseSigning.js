// Signs Android release builds (APK and AAB) with your Play upload key.
//
// The key is read from Gradle properties, normally in
// %USERPROFILE%\.gradle\gradle.properties, so it never lives in this repo:
//
//   CARPIN_UPLOAD_STORE_FILE=C:/Users/<you>/keystores/carpin-upload.jks
//   CARPIN_UPLOAD_KEY_ALIAS=carpin-upload
//   CARPIN_UPLOAD_STORE_PASSWORD=...
//   CARPIN_UPLOAD_KEY_PASSWORD=...
//
// Without those properties, release builds fall back to the debug key (fine for
// sideloading, rejected by Google Play) and Gradle prints a warning.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = 'CARPIN_UPLOAD_STORE_FILE';

const RELEASE_SIGNING = `
        release {
            if (findProperty('CARPIN_UPLOAD_STORE_FILE')) {
                storeFile file(findProperty('CARPIN_UPLOAD_STORE_FILE'))
                storePassword findProperty('CARPIN_UPLOAD_STORE_PASSWORD')
                keyAlias findProperty('CARPIN_UPLOAD_KEY_ALIAS')
                keyPassword findProperty('CARPIN_UPLOAD_KEY_PASSWORD')
            }
        }`;

const RELEASE_SIGNING_CHOICE = `if (findProperty('CARPIN_UPLOAD_STORE_FILE')) {
                signingConfig signingConfigs.release
            } else {
                logger.warn('CarPin: CARPIN_UPLOAD_STORE_FILE is not set, signing the release build with the DEBUG key (Google Play will reject it).')
                signingConfig signingConfigs.debug
            }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (src.includes(MARKER)) return cfg;

    // 1. buildTypes.release: use the upload key when it's configured.
    const releaseType = /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/;
    if (!releaseType.test(src)) throw new Error('withReleaseSigning: release buildType not found in app/build.gradle');
    src = src.replace(releaseType, `$1${RELEASE_SIGNING_CHOICE}`);

    // 2. signingConfigs: add a release config after the debug one.
    const debugSigning = /(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/;
    if (!debugSigning.test(src)) throw new Error('withReleaseSigning: signingConfigs.debug not found in app/build.gradle');
    src = src.replace(debugSigning, `$1${RELEASE_SIGNING}`);

    cfg.modResults.contents = src;
    return cfg;
  });
};

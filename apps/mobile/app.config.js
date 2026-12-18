// Extends app.json. EXPO_BASE_URL serves the web build under a path prefix,
// e.g. "/survey" on the Vercel demo, where the mapping web app owns "/".
// ANDROID_VERSION_CODE is set by the Android release workflow (every Play
// upload needs a higher versionCode than the last).
const versionCode = Number(process.env.ANDROID_VERSION_CODE) || undefined;

module.exports = ({ config }) => ({
  ...config,
  android: { ...config.android, ...(versionCode ? { versionCode } : {}) },
  experiments: { ...config.experiments, ...(process.env.EXPO_BASE_URL ? { baseUrl: process.env.EXPO_BASE_URL } : {}) },
});

// Extends app.json. EXPO_BASE_URL serves the web build under a path prefix,
// e.g. "/survey" on the Vercel demo, where the mapping web app owns "/".
// ANDROID_VERSION_CODE is set by the Android release workflow (every Play
// upload needs a higher versionCode than the last).
const versionCode = Number(process.env.ANDROID_VERSION_CODE) || undefined;
// Sentry's plugin uploads source maps and native debug files during a release
// build. It needs SENTRY_AUTH_TOKEN (plus SENTRY_ORG / SENTRY_PROJECT), and the
// build fails without one, so it is only added when the token is there.
const sentryPlugin = process.env.SENTRY_AUTH_TOKEN
  ? [["@sentry/react-native/expo", { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT ?? "rigg-survey" }]]
  : [];

// Android push notifications go through Firebase Cloud Messaging, which needs the
// app's google-services.json from Firebase. CI writes it from a secret and passes
// its path here; without it the build works and Android phones just get no pushes.
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON || undefined;

module.exports = ({ config }) => ({
  ...config,
  plugins: [...(config.plugins ?? []), ...sentryPlugin],
  android: { ...config.android, ...(versionCode ? { versionCode } : {}), ...(googleServicesFile ? { googleServicesFile } : {}) },
  experiments: { ...config.experiments, ...(process.env.EXPO_BASE_URL ? { baseUrl: process.env.EXPO_BASE_URL } : {}) },
});

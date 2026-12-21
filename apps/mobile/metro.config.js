// Expo's default Metro config, plus Sentry's debug ids in each bundle so error
// reports from release builds map back to the source (see src/lib/sentry.ts).
const { getSentryExpoConfig } = require("@sentry/react-native/metro");

module.exports = getSentryExpoConfig(__dirname);

// Extends app.json. EXPO_BASE_URL serves the web build under a path prefix,
// e.g. "/survey" on the Vercel demo, where the mapping web app owns "/".
module.exports = ({ config }) => ({
  ...config,
  experiments: { ...config.experiments, ...(process.env.EXPO_BASE_URL ? { baseUrl: process.env.EXPO_BASE_URL } : {}) },
});

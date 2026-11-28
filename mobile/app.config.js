// Extends app.json (the static config stays there).
//
// Firebase (Android push via FCM, 2026-11-28): google-services.json is NOT in
// git — the repository is public. EAS builds read it from the secret file
// variable GOOGLE_SERVICES_JSON (`eas env:create --type file`, environments
// preview + production); local builds/dev use ./google-services.json, which
// mobile/.gitignore keeps out of commits.
module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json',
  },
});

# Builds and signing

EAS can build, sign and submit in the cloud. It is the simplest start. The routes
below are for doing without it, and they keep the keys with the owner.

## Google Play

1. CI runs `expo prebuild` and builds an app bundle (AAB). The version code comes
   from the CI run number, so it always rises.
2. The bundle is stored as a private or draft artifact.
3. On the owner's computer, remove the debug signature, then sign with the upload
   key. Play refuses a bundle with two signatures.

   ```sh
   zip -d app.aab 'META-INF/*'
   jarsigner -keystore <upload.keystore> app.aab <alias>
   ```

4. Upload with a script on the Play Developer API. Give its service account testing
   tracks only, so that production always needs a person.
5. Promote the same build from testing to production. Don't build again.

First release: Play also wants the content rating, target audience, data safety,
sign-in details for reviewers, and countries. Managed publishing isn't available
until the app has been published once. The language tag of release notes must match
the listing's.

Play rules, read December 2026. Check again:

- New apps and updates target Android 16 (API 36) since August 31, 2026.
  https://support.google.com/googleplay/android-developer/answer/11926878
- Personal developer accounts made after November 13, 2023 need a closed test with at
  least 12 testers for 14 days in a row before production.
  https://support.google.com/googleplay/android-developer/answer/14151465

## App Store

1. Use a fresh checkout, so nothing local leaks into the build.
2. `npx expo prebuild -p ios --clean`, then install the pods.
3. `xcodebuild archive` with an App Store Connect API key and
   `-allowProvisioningUpdates`.
4. Export with upload as the destination. The build shows up in TestFlight after
   processing.
5. Each upload needs a higher build number. Commit the raise to `main`.

Set `ITSAppUsesNonExemptEncryption` only after checking that it is true of the app.
Write each permission's reason in terms of what the person gets, and block the
permissions that libraries add and you don't use.

## Push notifications

- Send straight to APNs with a `.p8` key and to FCM with its v1 API, or use Expo's
  service. Keep keys on the server only.
- Tie a device's token to its session, so signing out stops its notifications.
- Ask for permission after sign-in, when the person can see what it is for.
- An Android channel keeps the sound it was created with. To change it, make a channel
  with a new id.
- Drop tokens that the services report as gone.

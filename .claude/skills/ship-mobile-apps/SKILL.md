---
name: ship-mobile-apps
description: Build, sign, test and release an Expo or React Native app on the App Store and Google Play. Use for TestFlight or Play internal builds, signing keys, store listings, screenshots, preview videos, App Review replies and push notifications.
---

# Ship mobile apps

Store releases are slow and partly permanent, so do the permanent things right the
first time and test on real phones before every review.

## Permanent choices

- The bundle id and package name can't change after release.
- **The Android upload key is made once.** Back it up in two places the owner
  controls. Never regenerate it, commit it or put it in CI.
- Once an iPad version is released, it can't be dropped. Turn tablet support on only
  if the layout has been designed for it.

## Three gates, each with its own yes

Get the owner's explicit go-ahead for each, every time. A yes to one is not a yes to
the next.

1. Upload to testers (TestFlight, Play internal testing)
2. Submit for review
3. Release to the public

Set releases to manual, so approval by the store doesn't publish the app by itself.

## Order of work

1. Read the Expo docs for the **exact SDK version** in `package.json`. APIs move
   between versions.
2. Configure native behavior in the app config, never in generated `ios/` and
   `android/` folders. Keep secrets and build numbers in the environment.
3. Build and sign. See [references/builds.md](references/builds.md).
4. Test on a real phone, with the list below.
5. Prepare the listing. See [references/store-listing.md](references/store-listing.md).
6. Submit with the reviewer's notes. See [references/app-review.md](references/app-review.md).
7. After release, raise the build number on `main` and rotate the reviewer's password.

## Real phone test

A simulator misses most of what fails. Before each review, on an iPhone and an
Android phone:

- [ ] A fresh install: sign up, sign in, sign out
- [ ] An update over the store version, with data in it
- [ ] Each permission allowed, and each refused
- [ ] The keyboard over every form's last field
- [ ] Airplane mode: create, edit, come back online, check on the web
- [ ] Photos, video and sound: record, play back, and see them arrive
- [ ] Share and print a PDF, and look at every page
- [ ] Dark mode, large text, and the smallest phone you support
- [ ] Background the app for ten minutes in the middle of a task

## Mistakes worth not repeating

- Photos were saved on the phone and never uploaded, and nothing said so. Show sync
  status on every screen that has unsent work.
- A build was sent to testers before the API it needed was deployed.
- The reviewer's address bounced once, the email provider blocked it, and codes
  stopped arriving. Send to that address before each submission.
- A PDF had an empty strip on iOS only. See the printing note in the
  `pdf-document-generators` skill.
- A new capability such as push needs a regenerated provisioning profile.

## Worked example

`apps/mobile/app.json`, `apps/mobile/app.config.js`, `apps/mobile/scripts/play.mjs`,
`.github/workflows/android-release.yml`, `apps/api/src/push.ts`.

---
name: launch-a-product
description: Take a web product from a repository to production. Use when setting up domains, hosting, a database, backups, staging, error monitoring, GDPR basics or a deploy runbook, or when checking whether a product is ready to launch.
---

# Launch a product

The goal is a product that a small team can run: every deploy is boring, every
failure tells someone, and any lost data can be brought back.

## Decide first

Settle these with the owner before building. They are expensive to change later.

- **Hosts.** Give each surface its own: `<domain>` for the marketing site,
  `app.<domain>` for the app, `api.<domain>` for the server, and `staging.` and
  `api-staging.` for tests. Moving the app off the apex later means redirects,
  cookies, sign-in callbacks and store links all change at once.
- **Region.** Put the database in the same region as the API. Check that it suits
  where customers' data has to live.
- **Who signs in where.** The owner makes the accounts, enters cards and accepts
  terms. Ask before anything that costs money, with the monthly price.

## Order of work

1. **Repository.** One monorepo: apps for site, web, API and mobile; packages for
   the domain model, database, API client, tokens and documents. Shared rules
   live once, in the domain package.
2. **Hosting.** Web and site on a static host, API as a container. See
   [references/hosting.md](references/hosting.md).
3. **Database and migrations.** Managed Postgres, migrations applied when the API
   starts. See [references/data.md](references/data.md).
4. **Email.** A transactional provider, separate from the team's inbox. Set DKIM,
   SPF, Return-Path and DMARC, then send to a real inbox and read the headers.
5. **Monitoring.** Errors, uptime and failed jobs. See
   [references/operations.md](references/operations.md).
6. **Backups, then a restore.** A backup nobody has restored doesn't count.
7. **Masked staging**, before any AI agent or contractor needs real-looking data.
8. **Privacy.** The P0 list in [references/privacy.md](references/privacy.md).
9. **Runbook**, written while everything is still fresh.
10. **Launch gate** below.

## Launch gate

Don't call it launched until each has been seen to work in production:

- [ ] Sign up, verify email, reset password and sign in on a clean browser
- [ ] One real payment with a full-discount, single-use code, then cancel
- [ ] A test error arrives in monitoring with no personal data in it
- [ ] Stopping the health check raises an alert that a person receives
- [ ] Last night's backup restored into a scratch database, with rows counted
- [ ] An open tab offers to refresh after a deploy, and loses no work
- [ ] Deleting an account removes its data and its files
- [ ] Privacy, terms, refund and security contact pages are public
- [ ] Preview and staging hosts can't be indexed
- [ ] The oldest app build still in use works with the new API

Write the test plan by area, and say who runs each test. Give the owner only the
ones that need their phone, inbox, card or judgment.

## Mistakes worth not repeating

- A new workspace package wasn't copied in the Dockerfile, so every deploy failed
  while the old server kept answering. **Watch the deploy, not just the merge.**
- A migration merged late had an older timestamp and was silently skipped.
- Adding a variable to the hosting file did nothing: the host only read that file
  when the app was created. Set it in the dashboard, then deploy.
- Webhook delivery failed for every customer because the guard against private
  addresses rejected IPv4 addresses written in IPv6 form.
- Making the repository private would have broken public release downloads and
  started charging for CI. List what depends on it being public first.

## Worked example

`scripts/vercel-build.mjs`, `scripts/build-api.mjs`, `apps/api/Dockerfile`,
`deploy/RUNBOOK.md`, `deploy/STAGING.md`, `deploy/cloud66/README.md`,
`.github/workflows/db-backup.yml`.

# Production runbook: restore, outages, errors, breaches

What runs where, how to tell something is wrong, and how to get data back.
Restore drill last done 2026-12-21 (see the end of this file); repeat it monthly.

## What runs where

| Piece | Where | Notes |
| --- | --- | --- |
| API (`apps/api`) | Cloud 66 app "RiggStudio API", one AWS EC2 server in Singapore (`ap-southeast-1`), `api.rigg.design` | Docker image from `apps/api/Dockerfile`. Every push to `main` deploys. Live editing rooms live in this process's memory. |
| Database | Neon project `riggstudio-production` (`purple-wildflower-28003115`), branch `main`, Singapore, Postgres 18 | Created through the Vercel Marketplace, so Neon's plan is changed and billed through Vercel. |
| Media (images, logos) | S3 bucket `riggstudio-media-prod` (Singapore) | The EC2 server reaches it through the instance profile `riggstudio-api-media`. A daily sweep deletes files no database row mentions, once they're 7 days old (`apps/api/src/housekeeping.ts`); Cloud 66 variable `MEDIA_SWEEP=dry` logs instead of deleting, `off` stops it. The first sweep copies everything it deletes to `backup/orphans-before-first-sweep/` once (every file nothing refers to, including ones still in their 7-day grace; marker `backup/first-sweep-backup-v2-done.txt`); that copy stays private (the bucket blocks all public access) and the lifecycle rule `expire-orphan-backup-30d` deletes it 30 days later. |
| Web app, survey web, website | Vercel project `signal-survey-demo` | `/api` is proxied to `api.rigg.design`. |
| Staging | Neon branch `staging`, weekly masked refresh | Masked copy for testing and Claude sessions: [STAGING.md](STAGING.md). |
| Error tracking | Sentry org `rigg-3d`: projects `riggstudio-api`, `riggstudio-web`, `rigg-survey` | Free Developer plan (5k errors a month). Uptime check on `https://api.rigg.design/health` every minute. |

## How you find out something is wrong

- **Sentry email**: a new high-priority issue in any of the three projects, or the uptime
  check failing 3 times in a row (API down for about 3 minutes).
- **Cloud 66 email**: a failed deploy or a server that stops sending heartbeats.
- Users: the web app shows a cloud icon with a warning when saves fail.

## The API is down

1. Check `https://api.rigg.design/health`. It answers `{"ok":true}` when the API and its
   process are up.
2. Cloud 66 > RiggStudio API: is the last deploy red? If a deploy broke it, roll back
   with Deploy > pick the previous build, or revert the commit on `main` (that redeploys).
3. Server unreachable: Cloud 66 > Servers > master > Reboot. If the EC2 instance itself
   is gone and Cloud 66 makes a new one, re-attach the instance profile
   `riggstudio-api-media` and set the metadata hop limit to 2, or media uploads fail.
4. Database errors in the logs (`ECONNREFUSED`, `too many connections`, `terminating
   connection`): check Neon's status page and the project's Monitoring tab. On the free
   plan the compute is capped at 0.25 CU; heavy load makes queries queue.

## Getting data back (Neon)

Neon keeps the full change history of the branch for a window: **6 hours on the free
plan**, up to 7 days on Launch (30 on Scale). Inside the window any moment can be
recovered. Outside it, only a separate backup (below) helps.

### A. Look at old data without touching production (safe, do this first)

1. Neon console > `riggstudio-production` > Branches > Create branch.
2. Parent `main`, "Point in time", pick the moment just before the mistake (UTC).
3. Open the new branch's SQL editor and check the rows you need.
4. Copy the rows back into production by hand (SQL `insert … select` through a
   connection to both, or export CSV and import), then delete the drill branch.

Use this when one team, one project or a few rows were damaged: it leaves everyone
else's work since then in place.

### B. Roll the whole database back (loses everything after the point)

Only when production as a whole is broken (bad migration, mass delete).

1. Put the API in maintenance: Cloud 66 > RiggStudio API > Maintenance mode on, so no
   new writes arrive.
2. Neon console > Branches > `main` > Restore > "From history", pick the time. Neon keeps
   the pre-restore state as a backup branch (`main_old_<time>`), so the restore itself
   can be undone.
3. The connection string does not change, so the API needs no new settings. Restart it
   (Cloud 66 > Deploy) so old connections are dropped.
4. Maintenance mode off. Check sign-in, the dashboard, and opening a flowmap.
5. Tell affected teams what window of work was lost.

### C. From the nightly copy in S3 (Neon itself is gone or the window has passed)

`.github/workflows/db-backup.yml` runs every night at 02:00 India time: it dumps the
database with the read-only role `backup_reader`, restores the dump into a scratch
Postgres to prove it works, and stores it at `s3://riggstudio-db-backups/daily/<date>.dump`
(kept 35 days). A red run emails the repo owner. Run it by hand from the Actions tab.

1. Download the dump: AWS console > S3 > `riggstudio-db-backups` > `daily/` > pick a date.
2. Make an empty database (a new Neon branch or project, or any Postgres 18).
3. `pg_restore --no-owner --no-privileges -d "<new database url>" <date>.dump`
4. Point the API at it: Cloud 66 > RiggStudio API > Settings > Variables > `DATABASE_URL`,
   then Deploy.

The connection string the job uses is in AWS SSM `/riggstudio/backup/database-url`
(SecureString). If `backup_reader`'s password changes in Neon, update it there.

### D. Migrations

Migrations run when the API starts (`MIGRATIONS_DIR`, Drizzle). A failing migration stops
the API from starting, so the old process keeps serving until the new one is healthy. To
undo a migration that did start, restore with B to a time before the deploy.

## Error tracking (Sentry)

- API: `apps/api/src/sentry.ts`. On when `SENTRY_DSN` is set; the Dockerfile sets the
  RiggStudio API key, so a Cloud 66 variable `SENTRY_DSN` with an empty value turns it off.
  Reports unexpected 500s, failed emails, webhooks, notifications, trial reminders,
  Paddle seat sync and unhandled rejections. 4xx answers are not errors.
- Web: `apps/web/src/sentry.ts`. Only production Vercel builds get a DSN
  (`scripts/vercel-build.mjs`, override with `SENTRY_DSN_WEB`).
- Rigg Survey: `apps/mobile/src/lib/sentry.ts`. Release builds report JS errors and native
  crashes; dev builds never do. Readable JS stack traces need source maps: set
  `SENTRY_AUTH_TOKEN` (a Sentry org token) and `SENTRY_ORG=rigg-3d` when building, which
  adds Sentry's Expo plugin to upload them (`app.config.js`). Without the token the build
  works and stack traces stay minified.
- Privacy: no request bodies, cookies, headers, query strings, SQL values, local
  variables, screenshots or replays. Reports carry at most the user's id.

## Security incidents and personal data breaches

A breach is any security problem that loses, leaks, changes or locks away personal data: a leaked
key or database URL, someone reading another team's projects, a public S3 object, a lost laptop
with production access, a vendor telling us they were breached. When in doubt, treat it as one and
start the log; deciding it was nothing is cheap.

**Clocks.** GDPR gives 72 hours from when we become aware to tell the supervisory authority,
unless the breach is unlikely to put anyone at risk. Our DPA (rigg.design/dpa, section 5) promises
customers notice without undue delay, aiming for 48 hours. If people face a high risk (passwords,
signatures, private photos exposed), they must be told directly too.

### 1. Contain (first hour)

- Leaked secret: rotate it where it lives and redeploy. DATABASE_URL: reset the Neon role password
  (Neon console, or MCP `reset_postgres_role_password`), update Cloud 66 Settings > Variables, Deploy.
  POSTMARK_SERVER_TOKEN, Paddle keys, GOOGLE_CLIENT_SECRET, Apple key: regenerate in that console,
  update Cloud 66 (and Vercel for Google), Deploy.
- Sessions possibly stolen: sign everyone out with `delete from sessions;` (and disconnect AI agents
  with `delete from oauth_grants;`) on production (people
  just log in again). For one person: Settings > Security, or delete their rows.
- Team API keys or webhook secrets leaked: revoke in /team > Integrations, or tell the team to.
- S3 object exposed: check the bucket still blocks all public access; files are only reachable
  through hour-long signed links, so a leaked link dies on its own.
- A bad deploy exposing data: roll back (Vercel: promote the previous deployment; API: Cloud 66
  redeploy of the previous commit).
- Keep evidence: don't delete logs, Sentry issues or the affected rows while investigating; take a
  Neon branch of the current state (section A above) before fixing data.

### 2. Assess (first day)

Write down in the breach log: what happened and when, when we found out, which teams and how many
people, what data (account details, project content, client signatures, photos), whether it was
encrypted or only hashes, and the likely harm. The audit log (`audit_events`), session list
(`sessions`), Cloud 66 and Vercel logs and Sentry are the places to look.

### 3. Notify (within 72 hours)

- **Customers** (we're their processor): email the owners of affected teams with what happened,
  what data, what we've done, and a contact. They decide whether to tell their clients.
- **Supervisory authority** (we're the controller for account data): if EEA, UK or Swiss users are
  affected and there's a risk to them. Until an EU representative is appointed, report to the
  authority where affected users live; for the UK, the ICO's online breach form. Report what you
  know within 72 hours and add the rest later.
- **People affected**, directly, when the risk is high: plain words, what to do (change password,
  watch for phishing).
- Vendor breaches: when a subprocessor reports one, follow the same steps for our customers.

### 4. Afterwards

Fix the cause, add a test or check that would have caught it, and finish the log entry with what
changed. Review this section once a year.

### Breach log

Every incident goes here, reportable or not (GDPR Article 33(5) asks for this record).

| Found (UTC) | What happened | Data and people affected | Reported to | Fixed by |
| --- | --- | --- | --- | --- |
| none yet | | | | |

Security reports from outside come to hey@rigg.design (rigg.design/.well-known/security.txt).

## Restore drill log

| Date | What | Result |
| --- | --- | --- |
| 2026-12-21 | Point-in-time branch of `main` at 08:40 UTC (`restore-drill-2026-12-21`), about 3.5 h back | Ready in seconds. 31 tables, 14 users, 6 projects, nothing newer than 08:40 (production then had 32 tables, 16 users, 15 projects: the newer table and rows are from after the point). |

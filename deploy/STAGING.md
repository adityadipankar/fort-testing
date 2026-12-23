# Staging: a masked copy of production

Staging runs the same code as production against a copy of the production
database in which every personal field has been replaced. It exists so that
testing, debugging and Claude sessions work on realistic data without anyone
outside Rigg (Anthropic included) processing customers' personal data.

**Rule: Claude sessions use staging, not production.** Anything that needs real
customer data (a support case about one team's project) is done by Aditya, or
by Claude with read access he grants for that one task.

## What runs where

| Piece | Where | Notes |
| --- | --- | --- |
| Database | Neon project **`riggstudio-staging`** (`silent-wave-89605698`, Singapore, Free plan, made through Vercel's Neon integration, not linked to any Vercel project) | Separate from production: it shares no roles or passwords with it, and the Neon connector can be scoped to it alone. Holds only masked data. Connection string in AWS SSM `/riggstudio/staging/database-url` (and in `/riggstudio/staging/api-env`). |
| Refresh | GitHub Actions `.github/workflows/staging-refresh.yml` | Mondays 03:30 India time, by hand from the Actions tab, and whenever `deploy/staging/**` changes on `main`. |
| API | AWS Lightsail `riggstudio-api-staging` (Singapore, 1 GB, $7/month), static IP `riggstudio-api-staging-ip`, `api-staging.rigg.design` | Docker + Caddy (TLS). `.github/workflows/staging-deploy.yml` builds and ships the API on every push to the git branch `staging`. See "The staging server". |
| Web | Vercel project `signal-survey-demo`, custom environment **`staging`**, `staging.rigg.design` | Deploys from the git branch `staging`; `API_ORIGIN=https://api-staging.rigg.design`. |
| Media | S3 bucket `riggstudio-media-staging` | Empty at first. Staging can't read production's bucket, and masked records point at `staging/removed`, so old photos, floor plans, logos and covers show as missing. New uploads in staging work. |

## How the refresh works

1. Takes last night's backup from `s3://riggstudio-db-backups/daily/` (made by
   `db-backup.yml`). It never connects to production.
2. Restores it into a throwaway Postgres inside the GitHub job.
3. `deploy/staging/mask-and-check.sh`:
   - stops if the database has a text/jsonb column that isn't listed in
     `deploy/staging/columns.txt` (so a new column can't leak unreviewed);
   - notes every email, IP, client and person name in the copy (in the job only);
   - runs `deploy/staging/mask.sql`;
   - dumps the result and searches it for every one of those values, and stops
     if any is left or any account isn't on `@example.com`.
4. Only then empties the staging database and loads the masked copy into it.

If any step fails, staging keeps last week's data and GitHub emails the repo owner.

### What gets masked

| Data | Becomes |
| --- | --- |
| Account names and emails | `User 7`, `user-<tag>@example.com` (the same person gets the same address everywhere, so shares and invites still line up) |
| Passwords, Google/Apple links, avatars | Every account gets the one staging password (SSM `/riggstudio/staging/password`); Google/Apple sign-in is unlinked |
| Sessions, email tokens, sign-in codes, API keys, webhooks, webhook deliveries, Paddle event ids, phone push tokens, QuickBooks and Xero connections, client choice links and answers | Deleted |
| Team names, logos, company block (legal name, address, phone, email, tax number, bank details), allowed domains, Paddle ids | `Team 3`, removed or `masked` |
| Project names, clients, sites, descriptions, covers | `Project 12`, `Client <tag>`, `Site <tag>`, placeholder text |
| Client approvals and proposal acceptances | Names, emails, initials, signatures, IPs and browsers replaced; link tokens re-randomised |
| Invoices | Bill-to replaced; line descriptions, references and notes replaced |
| Free text inside designs and documents (comments, notes, annotations, text pages, terms, revision notes, cover titles) | `Lorem ipsum dolor sit amet (masked for staging).` |
| People named inside designs (comment authors, "by" fields) | `Person <tag>` |
| Media keys inside designs (photos, voice notes, floor plans, pictures) | `staging/removed` |
| Audit log | Actor and target replaced; every string in its details replaced |

Kept as is: ids, plans, roles, seats, dates, numbers, product and price data,
room, flowmap, BOM and template names, and the shape of every design. Room and
file names are kept because they are what testing needs; they are usually like
"Boardroom" or "FHR Flowmap 01". If a team ever names rooms after people, add
`rooms.name` to `mask.sql`.

### Changing the masking

- **New column** (a migration adds a text or jsonb column): the refresh stops
  until it is listed in `deploy/staging/columns.txt` as `mask` or `keep`. If it
  holds anything about a person or a client, mask it in `mask.sql` too.
- **New JSON field** in a design or document: `mask.sql` masks by key name
  (`staging_mask.scrub`). Add the key to the right list there if it is free
  text, a person, an email, contact details, an IP or a media key.
- Test locally before merging (needs Postgres and Node):

  ```bash
  createdb scratch && pg_restore --no-owner -d scratch <a dump of test data>
  SCRATCH_URL=postgres://localhost/scratch STAGING_PASSWORD=anything-15-chars-long \
    deploy/staging/mask-and-check.sh /tmp/masked.dump
  ```

  Never point `SCRATCH_URL` at a hosted database: the script rewrites it (it
  refuses `neon.tech` and `rigg.design` addresses).

## Using staging

- Sign in at `https://staging.rigg.design` with any masked account's email and
  the staging password. To find an account: Neon console > `riggstudio-staging` >
  SQL editor > `select u.email, t.name from users u join team_members m on m.user_id = u.id join teams t on t.id = m.team_id;`
- No email is sent (no Postmark token), so "Forgot password" is hidden; sign-in
  with Google and Apple is off; billing is Paddle sandbox or off.
- **Testing a change before it ships**: push the PR's branch to `staging`
  (`git push origin <branch>:staging --force`). The deploy workflow and Vercel deploy it;
  the API runs any new migrations on the staging branch when it starts. When done,
  put `staging` back to `main` (`git push origin main:staging --force`).
- After a refresh, re-run "Deploy staging API" from the Actions tab so the API
  re-applies migrations that are newer than production's.

## The staging server

- Lightsail instance `riggstudio-api-staging` (Ubuntu 24.04, `micro_3_0`: 1 GB RAM
  + 2 GB swap, 40 GB disk, IPv4 included, $7/month flat). Ports 22, 80, 443.
  First boot installs Docker; the app lives in `/opt/rigg` (`compose.yml`,
  `Caddyfile`, `.env`), from `deploy/staging/server/`.
- Deploys: `.github/workflows/staging-deploy.yml`, on push to `staging` or by hand.
  It assumes the AWS role `riggstudio-staging-deploy` (GitHub OIDC, branch
  `staging` only), which can read just these SSM parameters:

  | Parameter | What |
  | --- | --- |
  | `/riggstudio/staging/ssh-key` | SSH key for `ubuntu@` (Lightsail key pair `riggstudio-staging-deploy`) |
  | `/riggstudio/staging/api-env` | The API's `.env`: staging `DATABASE_URL`, `PUBLIC_API_URL`/`APP_URL` = staging.rigg.design, `LIVE_URL`, `MEDIA_BUCKET=riggstudio-media-staging` + keys of IAM user `riggstudio-api-staging` (that bucket only), `SEED=false`, `MEDIA_SWEEP=off`, `SENTRY_ENVIRONMENT=staging` |
  | `/riggstudio/staging/api-host` | The static IP |

  To change an API variable, edit `/riggstudio/staging/api-env` and re-run the
  workflow. No Postmark, Google, Apple, Paddle or admin variables on purpose.
- DNS: GoDaddy A `api-staging` > the static IP; CNAME `staging` > Vercel.
- Web: Vercel > `signal-survey-demo` > Environments > **staging**, branch
  `staging`, `API_ORIGIN=https://api-staging.rigg.design`, domain
  `staging.rigg.design`. No GA, Clarity or Sentry ids: `scripts/vercel-build.mjs`
  only adds them to production builds.
- Shell on the server: Lightsail console > instance > Connect.

## Claude's access

| Service | Production | Staging |
| --- | --- | --- |
| Neon | None, or read-only with Aditya's OK for one task | Full (project `riggstudio-staging`) |
| AWS | No reading of `riggstudio-media-prod` or the backups | Staging bucket, staging server |
| Cloud 66 / Vercel | Deploy and settings only, no data | Full (Lightsail server via AWS) |
| Sentry | Errors only (no bodies, user id only) | Full |

Agreed with Aditya 2026-12-21: Claude's AWS connector runs as IAM user
`claude-ops` (permission boundary `claude-ops-boundary` blocks the production
media and backup buckets, the backup SSM parameters and the production roles);
staging moves to its own Neon project `riggstudio-staging` and the Neon connector
is scoped to it; the production database password is rotated by Aditya.

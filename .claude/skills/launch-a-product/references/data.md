# Database, backups and staging

## Migrations

- Generate them from the schema, and apply them when the API starts. If one fails,
  the new process must stop while the old one keeps serving.
- Drizzle picks migrations by the `when` value in `meta/_journal.json`, not by file
  name. If two pull requests each add one, the later to merge must renumber its
  file **and** raise its `when` above the other's, or it never runs.
- Additive first: add the column, deploy, fill it, then remove the old one in a
  later release. Phones run old versions for months.
- When older apps save a whole document, they drop fields they don't know. Have
  clients say which newer fields they understand, and let the API put back the rest.

## Backups

Three ways back, for three kinds of loss:

| Loss | Way back |
| --- | --- |
| A few rows, noticed soon | Branch the database at a time before it, and copy the rows |
| Everything wrong, noticed soon | Maintenance mode, then restore to that time |
| The provider or account is gone | Last night's dump, kept in another account or provider |

How far back a point-in-time restore reaches depends on the database plan. Check it
before relying on it.

The nightly job:

1. Runs in CI on `main` only, with a role it gets through OIDC. No keys stored.
2. Reads the connection string from a secret store. It belongs to a read-only role.
3. Dumps in the custom format.
4. Restores into a scratch Postgres in the same job and counts rows. It fails when
   a table that should have rows is empty.
5. Uploads, with an expiry on the bucket (35 days here).
6. Tells someone only when it fails.

Scheduled CI runs can start hours late. Once a month, do a restore by hand and log
how long it took.

## Masked staging

Staging holds the real shape of the data with nobody's details in it.

- Refresh it from the **backup**, never from production itself.
- Keep a list of every text and JSON column, marked `mask` or `keep`. The refresh
  stops at a column that isn't listed, and a test in the pull request catches new
  ones earlier.
- After masking, collect the original values and search the masked dump for them.
  Stop on any hit, or any email that isn't at `example.com`.
- Refuse to run the masking against a hosted database, in case the address is wrong.
- A database branch may copy the parent's role passwords. Reset them at once.
- Give staging no live keys for email, billing, push or analytics.
- AI agents and new tools get staging, never production.

Worked example: `deploy/staging/`, `.github/workflows/staging-refresh.yml`,
`packages/db/test/staging-columns.test.ts`.

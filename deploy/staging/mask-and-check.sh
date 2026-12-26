#!/usr/bin/env bash
# Masks a scratch copy of production and proves it worked. Used by
# .github/workflows/staging-refresh.yml; runs locally too (see deploy/STAGING.md).
#
#   SCRATCH_URL=postgres://... STAGING_PASSWORD=... deploy/staging/mask-and-check.sh out.dump
#
# SCRATCH_URL must be a throwaway database holding a restored production backup:
# this script rewrites it. It refuses to run against a Neon host.
# Prints counts only, never a value it found.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="${1:?usage: mask-and-check.sh <output.dump>}"
: "${SCRATCH_URL:?set SCRATCH_URL to the throwaway database}"
: "${STAGING_PASSWORD:?set STAGING_PASSWORD (the one password every staging account gets)}"
case "$SCRATCH_URL" in *neon.tech*|*rigg.design*) echo "Refusing: SCRATCH_URL points at a hosted database, not a scratch copy." >&2; exit 1 ;; esac
work="$(mktemp -d -t staging-mask.XXXXXX)"
cleanup() { find "$work" -mindepth 1 -delete; rmdir "$work"; }
trap cleanup EXIT
q() { psql "$SCRATCH_URL" -v ON_ERROR_STOP=1 -At "$@"; }

echo "1/4 Every text/jsonb column must be reviewed in columns.txt"
q -c "select table_name || '.' || column_name from information_schema.columns
      where table_schema = 'public' and data_type in ('text','jsonb','json','character varying','character','inet','bytea','USER-DEFINED','ARRAY')
      order by 1" | sort > "$work/db-columns"
grep -vE '^\s*(#|$)' "$here/columns.txt" | awk '{print $1}' | sort > "$work/listed"
unlisted="$(comm -23 "$work/db-columns" "$work/listed")"
if [ -n "$unlisted" ]; then
  echo "These columns are not in deploy/staging/columns.txt. Decide mask or keep, update mask.sql if mask, then rerun:" >&2
  echo "$unlisted" >&2
  exit 1
fi

echo "2/4 Collecting the personal values that must not survive (kept in this job only)"
q -c "
  select distinct lower(trim(v)) from (
    select email as v from users union all select name from users where name like '% %'
    union all select email from project_members union all select email from invites
    union all select client_email from approval_links union all select decided_email from approval_links
    union all select client_name from approval_links union all select decided_name from approval_links
    union all select decided_ip from approval_links
    union all select accepted_email from proposal_links union all select accepted_name from proposal_links union all select accepted_ip from proposal_links
    union all select email from proposal_acceptances union all select name from proposal_acceptances
    union all select signature from proposal_acceptances union all select ip from proposal_acceptances
    union all select bill_to ->> 'email' from invoices union all select bill_to ->> 'name' from invoices
    union all select settings #>> '{company,email}' from teams union all select settings #>> '{company,legalName}' from teams
    union all select settings #>> '{company,phone}' from teams union all select settings #>> '{company,taxNumber}' from teams
    union all select name from teams where name like '% %'
    union all select client from projects
    union all select actor_email from audit_events
    union all select ip from sessions
    union all select email from package_shares union all select email from package_guests union all select name from package_guests
  ) s where length(trim(coalesce(v, ''))) >= 8" > "$work/originals"
echo "   $(wc -l < "$work/originals") values"

echo "3/4 Masking"
hash="$(STAGING_PASSWORD="$STAGING_PASSWORD" node -e '
  const { scryptSync, randomBytes } = require("node:crypto");
  const salt = randomBytes(16);
  const key = scryptSync(process.env.STAGING_PASSWORD.normalize("NFKC"), salt, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  process.stdout.write(`scrypt$16384$8$1$${salt.toString("base64")}$${key.toString("base64")}`);')"
psql "$SCRATCH_URL" -v ON_ERROR_STOP=1 -q -v staging_password_hash="$hash" -f "$here/mask.sql"

echo "4/4 Checking nothing personal is left"
pg_dump --format=plain --no-owner --no-privileges "$SCRATCH_URL" > "$work/masked.sql"
bad_accounts="$(q -c "select count(*) from users where email not like '%@example.com'")"
leaks=0
if [ -s "$work/originals" ]; then leaks="$(grep -F -i -o -f "$work/originals" "$work/masked.sql" | wc -l || true)"; fi
echo "   accounts not on @example.com: $bad_accounts; original values still present: $leaks"
if [ "$bad_accounts" != "0" ] || [ "$leaks" != "0" ]; then
  echo "Masking left personal data behind. Nothing was written to staging." >&2
  exit 1
fi

pg_dump --format=custom --no-owner --no-privileges --file="$out" "$SCRATCH_URL"
echo "Masked copy written to $out"

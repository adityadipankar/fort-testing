# Monitoring and the runbook

## Errors

- Report errors only. Turn tracing and replay off until someone will read them.
- Strip request bodies, cookies, headers, query strings, SQL values and local
  variables. Send a user id, never a name or an email.
- Ignore noise you can't fix: browser extensions, stale tabs after a deploy, a
  dropped connection.
- Run it in production builds only. Upload source maps, and don't publish them.
- Send a deliberate error from each surface after setup.

## Uptime and jobs

- Check `/health` from outside each minute. Alert after three failures in a row.
- Scheduled jobs alert when they fail **and** when they don't run at all.
- Email people about failures only. Messages about every deploy get ignored, and
  then so do the ones that matter.

## Runbook

One file in the repository, written for someone who is worried and in a hurry:

1. **What runs where**: each part, its dashboard, and who can sign in.
2. **How you find out**: which alert means what.
3. **The API is down**: check health, the last deploy, the database. How to roll back.
4. **Data is gone or wrong**: the three ways back, with commands.
5. **A migration failed**.
6. **A breach**: contain, assess, notify, then fix the cause. Deadlines included.
7. **Logs**: drills and incidents, with dates.

Never put secrets in it. Name where they are kept.

After an incident, add what was missing from the runbook the same day.

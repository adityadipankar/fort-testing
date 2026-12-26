-- Masks a copy of the production database for staging.
--
-- Run by .github/workflows/staging-refresh.yml on a THROWAWAY Postgres inside the
-- GitHub runner, restored from last night's backup. Never run it against
-- production: it rewrites every personal field in place.
--
--   psql -v ON_ERROR_STOP=1 -v staging_password_hash="scrypt$..." -f mask.sql
--
-- What it does (see deploy/STAGING.md for the why):
--   * people: names, emails, avatars, Google/Apple ids replaced; every account
--     gets the one staging password; sessions, sign-in codes and email tokens deleted
--   * teams: name, logo, company block (address, phone, tax number, bank details),
--     allowed domains and Paddle ids replaced or cleared
--   * clients: names, emails, signatures, initials, IPs and browsers on approvals,
--     acceptances and invoices replaced; link tokens re-randomised
--   * free text (descriptions, notes, comments, text pages, terms) replaced
--   * media keys (photos, floor plans, covers, logos, fonts) pointed at nothing,
--     so staging never reads production files
--   * API keys, webhooks and their deliveries, Paddle event ids, phone push tokens and
--     QuickBooks / Xero connections deleted, so staging can't reach a real phone or books
--   * links where a client picks options, and what they picked, deleted
-- Every text/jsonb column must be listed in deploy/staging/columns.txt; the
-- workflow refuses to run when a new column appears that nobody has reviewed.

begin;

create schema staging_mask;

-- ---------------------------------------------------------------- helpers

-- A short stable tag from any value, so the same person masks the same way everywhere.
create function staging_mask.tag(v text) returns text language sql immutable as
$$ select substr(md5(coalesce(v, '')), 1, 8) $$;

create function staging_mask.lorem(v text) returns text language sql immutable as
$$ select case when coalesce(v, '') = '' then coalesce(v, '') else 'Lorem ipsum dolor sit amet (masked for staging).' end $$;

create function staging_mask.person(v text) returns text language sql immutable as
$$ select case when coalesce(v, '') = '' then coalesce(v, '') else 'Person ' || staging_mask.tag(lower(trim(v))) end $$;

-- Old email -> masked email. Accounts first (so project shares and invites still
-- point at the same account), then any other address seen anywhere.
create table staging_mask.emails (old text primary key, new text not null);
insert into staging_mask.emails
  select lower(email), 'user-' || staging_mask.tag(id) || '@example.com' from users
  on conflict do nothing;

create function staging_mask.email(v text) returns text language sql stable as
$$ select case when coalesce(v, '') = '' then coalesce(v, '')
  else coalesce((select new from staging_mask.emails where old = lower(trim(v))), 'guest-' || staging_mask.tag(lower(trim(v))) || '@example.com') end $$;

-- Walks any JSON document and masks by key name. Strings only: numbers, ids,
-- positions and product data pass through untouched.
create function staging_mask.scrub(j jsonb) returns jsonb language plpgsql stable as
$$
declare
  k text;
  v jsonb;
  s text;
  result jsonb;
begin
  if j is null then return null; end if;
  case jsonb_typeof(j)
    when 'object' then
      result := '{}'::jsonb;
      for k, v in select * from jsonb_each(j) loop
        if jsonb_typeof(v) = 'string' then
          s := v #>> '{}';
          if k in ('text', 'notes', 'note', 'description', 'comment', 'body', 'terms', 'footer',
                   'paymentInstructions', 'title', 'subtitle', 'client', 'site', 'licenceNote', 'lastError') then
            v := to_jsonb(staging_mask.lorem(s));
          elsif k in ('author', 'by', 'resolvedBy', 'preparedBy', 'submittedBy', 'createdByName',
                      'recordedByName', 'actorName', 'decidedName', 'acceptedName', 'clientName', 'legalName', 'contactName') then
            v := to_jsonb(staging_mask.person(s));
          elsif k in ('email', 'clientEmail', 'decidedEmail', 'acceptedEmail', 'actorEmail') then
            v := to_jsonb(staging_mask.email(s));
          elsif k in ('phone', 'address', 'taxNumber', 'website', 'signature', 'initials') then
            v := to_jsonb(case when s = '' then '' else 'masked' end);
          elsif k in ('ip', 'userAgent', 'decidedIp', 'acceptedIp', 'decidedUserAgent', 'acceptedUserAgent', 'location') then
            v := to_jsonb(''::text);
          elsif k in ('key', 'imageKey', 'uri', 'logoKey', 'avatarKey', 'fileKey', 'coverImage') then
            v := to_jsonb(case when s = '' then '' else 'staging/removed' end);
          end if;
        elsif k = 'allowedDomains' then
          v := '[]'::jsonb;
        else
          v := staging_mask.scrub(v);
        end if;
        result := result || jsonb_build_object(k, v);
      end loop;
      return result;
    when 'array' then
      select coalesce(jsonb_agg(staging_mask.scrub(e) order by i), '[]'::jsonb) into result
        from jsonb_array_elements(j) with ordinality as t(e, i);
      return result;
    else
      return j;
  end case;
end
$$;

-- Every string in a document becomes "masked" (numbers and booleans stay): for
-- free-form logs such as audit details ("from"/"to" of a rename, an email).
create function staging_mask.blank(j jsonb) returns jsonb language plpgsql immutable as
$$
declare
  result jsonb;
begin
  case jsonb_typeof(j)
    when 'string' then return to_jsonb('masked'::text);
    when 'object' then
      select coalesce(jsonb_object_agg(key, staging_mask.blank(value)), '{}'::jsonb) into result from jsonb_each(j);
      return result;
    when 'array' then
      select coalesce(jsonb_agg(staging_mask.blank(e) order by i), '[]'::jsonb) into result
        from jsonb_array_elements(j) with ordinality as t(e, i);
      return result;
    else return j;
  end case;
end
$$;

-- Numbered labels ("Team 3", "Project 12") in creation order, so staging reads naturally.
create table staging_mask.labels as
  select 'team' as kind, id, 'Team ' || row_number() over (order by created_at, id) as label from teams
  union all
  select 'project', id, 'Project ' || row_number() over (order by created_at, id) from projects
  union all
  select 'user', id, 'User ' || row_number() over (order by created_at, id) from users;

-- ---------------------------------------------------------------- delete what staging must never hold

delete from sessions;
delete from login_codes;
delete from email_tokens;
delete from guest_sessions;
delete from guest_sign_ins;
delete from package_shares;
delete from package_comments;
delete from package_guests;
delete from api_keys;
delete from oauth_clients; -- takes their grants and tokens with them (cascade)
delete from webhook_deliveries;
delete from webhooks;
delete from billing_events;
delete from push_devices;
delete from accounting_syncs;
delete from accounting_connections;
delete from choice_answers;
delete from choice_links;

-- ---------------------------------------------------------------- people

update users u set
  email = staging_mask.email(u.email),
  name = case when u.name = '' then '' else (select label from staging_mask.labels l where l.kind = 'user' and l.id = u.id) end,
  password_hash = :'staging_password_hash',
  google_id = null,
  apple_id = null,
  avatar_key = null;

update invites set email = staging_mask.email(email), code_hash = md5(id || random()::text);
update project_members set email = staging_mask.email(email);

-- ---------------------------------------------------------------- teams

update teams t set
  name = (select label from staging_mask.labels l where l.kind = 'team' and l.id = t.id),
  settings = staging_mask.scrub(t.settings),
  logo_key = null,
  paddle_customer_id = null,
  paddle_subscription_id = null;

update team_fonts set file_key = 'staging/removed', file_name = '', licence_note = staging_mask.lorem(licence_note);

-- ---------------------------------------------------------------- projects and designs

update projects p set
  name = (select label from staging_mask.labels l where l.kind = 'project' and l.id = p.id),
  client = case when p.client = '' then '' else 'Client ' || staging_mask.tag(lower(trim(p.client))) end,
  site = case when p.site = '' then '' else 'Site ' || staging_mask.tag(p.id) end,
  description = staging_mask.lorem(p.description),
  cover_image = null;

update rooms set
  description = staging_mask.lorem(description),
  surveyed_by = staging_mask.person(surveyed_by),
  assigned_to = staging_mask.person(assigned_to),
  survey = staging_mask.scrub(survey);

update sketch_revisions set survey = staging_mask.scrub(survey), submitted_by = staging_mask.person(submitted_by);
update room_options set design = staging_mask.scrub(design), edited_by = staging_mask.person(edited_by);
update flowmap_versions set design = staging_mask.scrub(design), name = case when name = '' then '' else 'Version ' || staging_mask.tag(id) end,
  description = staging_mask.lorem(description), edited_by = staging_mask.person(edited_by);
update room_templates set data = staging_mask.scrub(data);
update library_items set data = staging_mask.scrub(data);
update library_updates set before = staging_mask.scrub(before);
update bom_sheets set doc = staging_mask.scrub(doc);
update proposals set doc = staging_mask.scrub(doc), name = 'Proposal ' || staging_mask.tag(id);
update drawing_packages set doc = staging_mask.scrub(doc), name = 'Drawing package ' || staging_mask.tag(id);
update drawing_package_issues set
  content = staging_mask.scrub(content) || jsonb_build_object('companyName', 'Team',
    'project', jsonb_build_object('name', 'Project', 'client', '', 'site', '')),
  name = case when name = '' then '' else 'Version ' || rev end,
  description = staging_mask.lorem(description),
  "by" = staging_mask.person("by");
update billing_schedules set schedule = staging_mask.scrub(schedule);

-- ---------------------------------------------------------------- clients: approvals, acceptances, invoices

update approval_links a set
  token = md5(a.id || random()::text) || md5(random()::text),
  snapshot = jsonb_set(jsonb_set(jsonb_set(staging_mask.scrub(a.snapshot),
      '{team,name}', to_jsonb(coalesce((select t.name from teams t join projects p on p.team_id = t.id join rooms r on r.project_id = p.id join room_options o on o.room_id = r.id where o.id = a.option_id), 'Team')), true),
      '{project,name}', to_jsonb(coalesce((select p.name from projects p join rooms r on r.project_id = p.id join room_options o on o.room_id = r.id where o.id = a.option_id), 'Project')), true),
      '{preparedBy}', to_jsonb(staging_mask.person(a.snapshot ->> 'preparedBy')), true),
  client_name = staging_mask.person(a.client_name),
  client_email = staging_mask.email(a.client_email),
  created_by_name = staging_mask.person(a.created_by_name),
  decided_name = staging_mask.person(a.decided_name),
  decided_email = staging_mask.email(a.decided_email),
  decided_ip = '',
  decided_user_agent = '',
  comment = staging_mask.lorem(a.comment);

update proposal_links set
  token = md5(id || random()::text) || md5(random()::text),
  created_by_name = staging_mask.person(created_by_name),
  accepted_name = staging_mask.person(accepted_name),
  accepted_email = staging_mask.email(accepted_email),
  accepted_ip = '',
  accepted_user_agent = '';

update proposal_acceptances set
  name = staging_mask.person(name),
  initials = case when initials = '' then '' else 'XX' end,
  email = staging_mask.email(email),
  signature = case when signature = '' then '' else 'Signed (masked)' end,
  terms = staging_mask.lorem(terms),
  ip = '',
  user_agent = '',
  snapshot = staging_mask.scrub(snapshot);

update invoices set
  bill_to = jsonb_build_object(
    'name', staging_mask.person(bill_to ->> 'name'),
    'email', staging_mask.email(bill_to ->> 'email'),
    'address', case when coalesce(bill_to ->> 'address', '') = '' then '' else 'masked' end,
    'taxNumber', case when coalesce(bill_to ->> 'taxNumber', '') = '' then '' else 'masked' end),
  lines = staging_mask.scrub(lines),
  reference = staging_mask.lorem(reference),
  notes = staging_mask.lorem(notes),
  token = case when token is null then null else md5(id || random()::text) || md5(random()::text) end;

update invoice_payments set
  reference = staging_mask.lorem(reference),
  note = staging_mask.lorem(note),
  recorded_by_name = staging_mask.person(recorded_by_name);

-- ---------------------------------------------------------------- logs and inbox

update audit_events set
  actor_name = staging_mask.person(actor_name),
  actor_email = staging_mask.email(actor_email),
  target_name = case when target_name = '' then '' else 'Masked' end,
  project_name = coalesce((select p.name from projects p where p.id = audit_events.project_id), case when project_name = '' then '' else 'Project' end),
  details = staging_mask.blank(details);

update notifications set
  actor_name = staging_mask.person(actor_name),
  title = staging_mask.lorem(title),
  body = staging_mask.lorem(body);

drop schema staging_mask cascade;

commit;

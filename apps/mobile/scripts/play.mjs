#!/usr/bin/env node
// Google Play's publishing API for Rigg Survey (the Android package in
// app.json), with an upload service account's key (adapted from the Ragya
// app's script, which uses the same account):
//
//   node scripts/play.mjs status
//     what each track holds
//   node scripts/play.mjs upload [--track internal] [--notes "…"] [--rollout 0.2] [--aab <file>]
//     uploads --aab <file> (a bundle signed with the upload key) to a track, Internal testing
//     unless --track says otherwise (internal, alpha, beta or production)
//   node scripts/play.mjs promote <version code> [--track production] [--notes "…"] [--rollout 0.2]
//     puts a version already uploaded on another track, Production unless
//     --track says otherwise
//
// --rollout gives the release to that share of people (0.2 is 20%), and
// --notes is the "What's new" text (en-US). --draft leaves the release a
// draft in Play Console. Production releases go to Google's review when the
// change is committed (Managed publishing is off); --hold-review leaves
// them for Play Console → Publishing overview instead.
//
// The key is ~/.google-play/ragya-upload.json, or the file PLAY_KEY names.
// The account needs release rights for Rigg Survey in Play Console.
// Only Node's own modules are used, so there's nothing to install.
import { createSign } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// the app this project builds (expo.android.package in app.json)
const PACKAGE = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')).expo?.android?.package;
if (!PACKAGE) {
  console.error("Can't find expo.android.package in app.json");
  process.exit(1);
}
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}`;
const UPLOAD = `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PACKAGE}`;

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

// the command, its arguments and its options
const [command, ...rest] = process.argv.slice(2);
const args = [];
const opts = {};
const VALUED = ['track', 'notes', 'rollout', 'aab'];
const FLAGS = ['draft', 'hold-review'];
for (let i = 0; i < rest.length; i++) {
  const name = rest[i].startsWith('--') ? rest[i].slice(2) : null;
  if (name === null) args.push(rest[i]);
  else if (FLAGS.includes(name)) opts[name] = true;
  else if (VALUED.includes(name) && i + 1 < rest.length) opts[name] = rest[++i];
  else fail(`Unknown option --${name}`);
}
if (!['status', 'upload', 'promote'].includes(command)) {
  fail('Usage: node scripts/play.mjs status | upload [--track internal] | promote <version code> [--track production]');
}
const share = opts.rollout === undefined ? undefined : Number(opts.rollout);
if (share !== undefined && !(share > 0 && share < 1)) {
  fail('--rollout takes a share between 0 and 1, like 0.2 for 20%');
}

// A token for the API, from a JWT signed with the service account's key
const keyFile = process.env.PLAY_KEY || join(homedir(), '.google-play', 'ragya-upload.json');
if (!existsSync(keyFile)) {
  fail(`No key at ${keyFile}. The README says how to make one.`);
}
const key = JSON.parse(readFileSync(keyFile, 'utf8'));
const tokenUri = key.token_uri || 'https://oauth2.googleapis.com/token';
const accessToken = async () => {
  const now = Math.floor(Date.now() / 1000);
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
    iss: key.client_email,
    scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: tokenUri,
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url');
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  });
  const body = await res.json();
  if (!res.ok) fail(`Google didn't accept the key: ${body.error_description || body.error || res.status}`);
  return body.access_token;
};
const token = await accessToken();

const call = async (method, url, body, type = 'application/json') => {
  const res = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body !== undefined && { 'content-type': type }) },
    body: body === undefined || type !== 'application/json' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) throw new Error(data.error?.message || `${res.status} ${res.statusText}`);
  return data;
};

// a release of one version on a track, from the options
const release = (versionCode) => {
  const r = { versionCodes: [String(versionCode)], status: 'completed' };
  if (share !== undefined) {
    r.status = 'inProgress';
    r.userFraction = share;
  }
  if (opts.draft) r.status = 'draft';
  if (opts.notes) r.releaseNotes = [{ language: 'en-US', text: opts.notes }];
  return r;
};
// Play names a release after its version, "228 (5.0.1)", unless given a name
const describe = (track, r) =>
  `${track}: ${r.name || (r.versionCodes || []).join(', ') || '(none)'}, ` +
  `${r.status}${r.userFraction ? ` to ${Math.round(r.userFraction * 100)}%` : ''}`;

// Every change happens in an edit, which is committed or thrown away
const edit = await call('POST', `${API}/edits`, {});
const editUrl = `${API}/edits/${edit.id}`;
try {
  if (command === 'status') {
    const { tracks = [] } = await call('GET', `${editUrl}/tracks`);
    for (const t of tracks) {
      for (const r of t.releases?.length ? t.releases : [{ status: 'empty' }]) console.log(describe(t.track, r));
    }
    await call('DELETE', editUrl);
    process.exit(0);
  }

  let versionCode;
  const track = opts.track || (command === 'upload' ? 'internal' : 'production');
  if (command === 'upload') {
    if (!opts.aab) throw new Error('Give the signed bundle with --aab <file>.');
    const aab = resolve(opts.aab);
    if (!existsSync(aab)) throw new Error(`No bundle at ${aab}.`);
    console.log(`Uploading ${aab}…`);
    const bundle = await call('POST', `${UPLOAD}/edits/${edit.id}/bundles?uploadType=media`, readFileSync(aab), 'application/octet-stream');
    versionCode = bundle.versionCode;
    console.log(`Uploaded version code ${versionCode}.`);
  } else {
    versionCode = Number(args[0]);
    if (!Number.isInteger(versionCode)) throw new Error('promote takes the version code, like: promote 229');
  }

  const r = release(versionCode);
  await call('PUT', `${editUrl}/tracks/${track}`, { track, releases: [r] });
  await call('POST', `${editUrl}:commit${opts['hold-review'] ? '?changesNotSentForReview=true' : ''}`);
  console.log(`Done. ${describe(track, r)}.`);
  if (opts['hold-review']) console.log('Send it for review in Play Console → Publishing overview.');
} catch (e) {
  await call('DELETE', editUrl).catch(() => {});
  if (/changesNotSentForReview/.test(e.message)) {
    fail(`${e.message}\nRun it again with --hold-review, then send the change for review in Play Console → Publishing overview.`);
  }
  fail(e.message);
}

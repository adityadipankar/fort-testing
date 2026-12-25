# Hosting

## DNS

Keep DNS at the registrar and point records at the hosts. Before changing any
record, save the current ones, and leave mail records (MX, SPF, DKIM, DMARC)
alone. Lower the TTL a day before a move. The old host should redirect, path
included, for as long as old links exist.

## Web app and marketing site (Vercel)

One project can serve several hosts from one build, using host-based routes:

- The marketing host serves static pages. Unknown paths go to the app host with a
  permanent redirect, except the API, assets and the version file.
- The app host serves the app for every path, and `noindex`.
- `/api/*` is proxied to the API, so cookies stay first-party. The proxy can't
  carry WebSockets: open those straight to the API host with a one-use ticket
  fetched through the proxy.
- Previews get a `noindex` header. Analytics and monitoring ids go in only when
  the build is a production one.
- Serve `/.well-known/security.txt` and a favicon at the root.

### Telling open tabs about a new version

Bake a build id into the app and publish it in `version.json`, never cached.
Check it each minute and when the tab gets focus. When it differs, show "A new
version is ready" with a Refresh button. Never reload by yourself: someone may be
in the middle of something.

## API (container, for example Cloud 66 on AWS)

- Multi-stage Dockerfile: copy the manifests first for caching, install, bundle,
  then a slim final image that runs as a user other than root, with a health check
  on `/health`.
- **Each workspace package the API imports must be in the Dockerfile.** Check this
  whenever a package is added.
- If the bundler and a library both declare `require` through `createRequire`, the
  server crashes on start. Give the bundler's own a different name.
- Give the server access to storage with an instance role, not keys. If the server
  is replaced, attach the role again, and check that containers can reach the
  metadata service (hop limit 2).
- Deploy on each merge to `main`. Batch merges: each deploy takes minutes and may
  cost build time.
- A server that keeps live rooms in memory can't be scaled to two without shared
  state. Write that limit down.

## Files

A private bucket, with short-lived signed links for reading and writing. Allow only
the app's own hosts in CORS. Check type and size on the server. Clean uploaded SVGs
of scripts and outside links before serving them.

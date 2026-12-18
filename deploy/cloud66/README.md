# Deploying the API with Cloud 66 on AWS

The API ships as a Docker image built from `apps/api/Dockerfile` (build context:
the repository root). Cloud 66 builds it from GitHub, runs it on an EC2 server in
your AWS account, and puts its load balancer and TLS in front.

## What you need first
- A production Postgres connection string (`postgres://…?sslmode=require`).
  Not the existing Neon project that runs another site.
- The API's domain: `api.rigg.design`.
- The code on `main` (the service definition deploys branch `main`).

## 1. Give Cloud 66 access to AWS (once)
1. AWS console → IAM → Users → Create user, name `cloud66`, no console access.
2. Attach the permissions Cloud 66 asks for (its AWS setup page lists them;
   if it does not list them, start with `AmazonEC2FullAccess` and add any
   permission it reports missing).
3. Security credentials → Create access key → "Third-party service". Copy the key
   pair straight into Cloud 66 (Account → Cloud Providers → AWS). Do not paste it
   anywhere else.

## 2. Create the application
1. Cloud 66 dashboard → New Application → Container app (Docker, backed by
   Kubernetes, single server). On the legacy plan this is the v2 container stack;
   Deploy v3 (K3s) is not available there. Cloud 66 support confirmed
   (2026-12-17) that the first server of each application costs nothing extra on
   the legacy plan. The EC2 server itself is billed by AWS.
2. Link GitHub and grant the Cloud 66 GitHub app access to `fort-testing` only.
3. Choose the repo, branch `main`, environment `production`, name `signal-api`.
4. When asked for the service definition, paste `deploy/cloud66/service.yml`.
5. Deployment target: AWS, the region closest to your users, one server.
   `t3.small` (2 GB) is the smallest that runs comfortably; pick `t3.medium` if
   Cloud 66 warns about memory.
6. Environment variables (Application → Settings → Environment Variables):
   - `DATABASE_URL` = the production Postgres string
   - `SEED` = `false`
   - `POSTMARK_SERVER_TOKEN` = the Server API token of the Postmark server that
     sends app emails (password reset, email verification). Without it the apps
     hide "Forgot password?". The domain rigg.design must be verified in Postmark
     (DKIM and Return-Path DNS records in GoDaddy).
7. Start the deployment. The first build takes 15+ minutes.

## 3. Check it
- `https://<cloud66 hostname>/health` returns `{"ok":true}`.
- `https://<cloud66 hostname>/projects` returns `[]` on an empty database.

## 4. Domain and TLS
Add a DNS record for `api.rigg.design` (GoDaddy) pointing at the address Cloud 66 shows,
then add the domain under Network Settings and turn on Let's Encrypt.

## Redeploys
Cloud 66 can redeploy on every push to `main` (Application → Settings → Redeploy
hook, added as a GitHub webhook) or on demand from the dashboard.

## Local check
```sh
docker build -f apps/api/Dockerfile -t signal-api .
docker run --rm -p 8787:8787 -e DATABASE_URL=postgres://… -e SEED=false signal-api
curl localhost:8787/health
```
Migrations run automatically on start.

## How clients reach it
Vercel proxies `/api` to this server when the Vercel project has
`API_ORIGIN=https://api.rigg.design`, so the web app (app.rigg.design) and the
survey web app (survey.rigg.design, via `SURVEY_HOST`) keep first-party cookies.
Release builds of the mobile app use `https://app.rigg.design/api`.
`PUBLIC_API_URL` tells the API that public address (used for Google sign-in).

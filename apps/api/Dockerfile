# API container. Build from the repository root:
#   docker build -f apps/api/Dockerfile -t signal-api .
# Runtime env: DATABASE_URL (postgres://…), PORT (default 8787), SEED=false in production.

FROM node:22-slim AS build
WORKDIR /repo
RUN corepack enable
# Install with only the manifests first so dependency layers cache between deploys.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/report/package.json packages/report/
COPY packages/tokens/package.json packages/tokens/
RUN pnpm install --frozen-lockfile --filter @signal/api... --filter signal-mapping
COPY tsconfig.base.json ./
COPY scripts/build-api.mjs scripts/
COPY packages/core packages/core
COPY packages/db packages/db
COPY packages/report packages/report
COPY packages/tokens packages/tokens
COPY apps/api apps/api
RUN node scripts/build-api.mjs

FROM node:22-slim
ENV NODE_ENV=production PORT=8787 MIGRATIONS_DIR=/app/drizzle
# Error tracking (src/sentry.ts): the RiggStudio API project's public client key.
# Set SENTRY_DSN to an empty value in the host's variables to turn it off.
ENV SENTRY_DSN=https://cbc82f409de9eda82eea97cf5ce5cf32@o4512639543541760.ingest.us.sentry.io/4512639547539456
WORKDIR /app
COPY --from=build /repo/apps/api/dist ./
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--enable-source-maps", "server.mjs"]

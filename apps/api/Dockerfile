# The API, its Temporal worker and the two database steps share this image. Only the command differs:
#   API         node --enable-source-maps dist/main.js                      (default)
#   worker      node --enable-source-maps dist/worker.js                    (health check: node docker/worker-health.cjs)
#   migrations  node docker/migrate.cjs                                     (runs once, then exits)
#   seed        node dist/seed.js                                           (runs once, after the migrations)
# Build from the repository root: docker build -f apps/api/Dockerfile -t acp-api:local .

FROM node:22.24.0-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e AS base
# Prisma's engine needs OpenSSL, and the certificates to reach a managed database.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

FROM base AS build
ENV CI=1 npm_config_store_dir=/pnpm/store
WORKDIR /repo
# Corepack installs the pnpm version named in package.json.
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/contracts/package.json packages/contracts/
RUN --mount=type=cache,id=pnpm-api,target=/pnpm/store \
  pnpm install --frozen-lockfile --filter "@acp/api..."
COPY packages/contracts packages/contracts
COPY apps/api apps/api
RUN pnpm --filter @acp/contracts build && pnpm --filter @acp/api build
# A folder with the built API and its production packages, without the rest of the repository.
RUN --mount=type=cache,id=pnpm-api,target=/pnpm/store \
  pnpm --filter @acp/api --prod --legacy deploy /out \
  && apps/api/node_modules/.bin/prisma generate --schema /out/prisma/schema.prisma \
  && rm -rf /out/src /out/scripts /out/jest.config.js /out/tsconfig*.json /out/prisma.config.ts \
  && find /out/node_modules/.pnpm -path '*core-bridge/releases/*' -prune -type d \
    \( -name '*darwin*' -o -name '*windows*' \) -exec rm -rf {} +

FROM base AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out ./
USER 1000
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD ["node", "docker/api-health.cjs"]
CMD ["node", "--enable-source-maps", "dist/main.js"]

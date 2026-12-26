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

FROM base AS packages
ENV CI=1 npm_config_store_dir=/pnpm/store
WORKDIR /app
# Corepack installs the pnpm version named in package.json.
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/contracts/package.json packages/contracts/

FROM packages AS build
RUN --mount=type=cache,id=pnpm-api,target=/pnpm/store \
  pnpm install --frozen-lockfile --filter "@acp/api..."
COPY packages/contracts packages/contracts
COPY apps/api apps/api
RUN pnpm --filter @acp/contracts build && pnpm --filter @acp/api build

# The same locked versions, without the development packages.
FROM packages AS production
RUN --mount=type=cache,id=pnpm-api,target=/pnpm/store \
  pnpm install --frozen-lockfile --prod --filter "@acp/api..."
COPY apps/api/prisma/schema.prisma apps/api/prisma/
COPY apps/api/docker/migrate.cjs apps/api/docker/
# Writes the database client into the production packages. The unused system builds of Temporal are large.
RUN node apps/api/docker/migrate.cjs generate \
  && find node_modules/.pnpm -path '*core-bridge/releases/*' -prune -type d \
    \( -name '*darwin*' -o -name '*windows*' \) -exec rm -rf {} +

FROM base AS runtime
ENV NODE_ENV=production
WORKDIR /app/apps/api
COPY --from=production /app/node_modules /app/node_modules
COPY --from=production /app/apps/api/node_modules node_modules
COPY --from=production /app/packages/contracts/node_modules /app/packages/contracts/node_modules
COPY --from=build /app/packages/contracts/package.json /app/packages/contracts/
COPY --from=build /app/packages/contracts/dist /app/packages/contracts/dist
COPY --from=build /app/apps/api/dist dist
COPY apps/api/package.json ./
COPY apps/api/prisma prisma
COPY apps/api/docker docker
USER 1000
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD ["node", "docker/api-health.cjs"]
CMD ["node", "--enable-source-maps", "dist/main.js"]

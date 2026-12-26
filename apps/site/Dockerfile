# The website with the browser editor at /app/, as static files behind Caddy.
# Cloudflare Pages is the normal place for these files. This image is for running them anywhere else.
# Build from the repository root: docker build -f apps/site/Dockerfile -t acp-site:local .

FROM node:22.24.0-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e AS build
ENV CI=1 npm_config_store_dir=/pnpm/store
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/site/package.json apps/site/
COPY apps/web/package.json apps/web/
COPY packages/agent-runtime/package.json packages/agent-runtime/
COPY packages/contracts/package.json packages/contracts/
COPY packages/media-local/package.json packages/media-local/
COPY packages/ui/package.json packages/ui/
# The web editor compiles the source of media-local, so its packages are needed too.
RUN --mount=type=cache,id=pnpm-site,target=/pnpm/store \
  PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 pnpm install --frozen-lockfile --filter "@acp/site..." --filter "@acp/media-local..."
COPY packages/agent-runtime packages/agent-runtime
COPY packages/contracts packages/contracts
COPY packages/media-local packages/media-local
COPY packages/ui packages/ui
# The editor in the browser shares the project store of the desktop app.
COPY apps/desktop/src apps/desktop/src
COPY apps/web apps/web
COPY apps/site apps/site
RUN pnpm --filter @acp/contracts build && pnpm --filter @acp/web build && pnpm --filter @acp/site build
# The headers come from the same file that Cloudflare reads, so the two cannot drift apart.
RUN node apps/site/docker/headers-to-caddy.mjs apps/site/dist/_headers > /headers.caddy \
  && rm apps/site/dist/_headers

FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS runtime
# The binary may open ports below 1024. Port 8080 does not need that, and without it the container can drop every right.
RUN setcap -r /usr/bin/caddy && adduser -S -D -H -u 10001 site
COPY apps/site/docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /headers.caddy /etc/caddy/headers.caddy
COPY --from=build /repo/apps/site/dist /srv
RUN caddy validate --config /etc/caddy/Caddyfile
USER 10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/"]

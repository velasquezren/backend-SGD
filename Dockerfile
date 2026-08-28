# Production image. Two stages: `build` compiles TS -> dist/ and generates
# the Prisma client; `runtime` is what actually ships. `node_modules` is
# copied whole (not pruned to `--omit=dev`) into the runtime stage
# deliberately — `prisma`/`tsx` (devDependencies) need to stay available so
# `docker compose exec api npx prisma migrate deploy` and `... db seed`
# work against the running container without a separate image. On this
# project's 1 CPU/4GB target VPS, the extra ~150-200MB of devDependencies
# on disk costs nothing that matters; RAM/CPU (governed by
# docker-compose.prod.yml's `mem_limit`/`cpus`, not image size) are what's
# actually scarce there.
#
# Debian slim, not Alpine: Prisma's CLI (used for `migrate deploy`/`db
# seed`, not the runtime query path — see docs/adr/0001-database-and-orm.md,
# Prisma 7 talks to Postgres through `@prisma/adapter-pg`, a pure-JS driver,
# not a native query-engine binary) still needs its schema/migration engine
# binaries at CLI-invocation time, and those are far more reliably
# available for glibc (Debian) than musl (Alpine) — not worth the smaller
# base image for the breakage risk on a project this size.
FROM node:24-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx prisma generate
RUN npm run build

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts ./prisma.config.ts
COPY --from=build /app/package.json ./package.json

# Non-root: defense in depth, standard practice for a container reachable
# from the internet (behind Caddy — see docker-compose.prod.yml).
RUN useradd --system --create-home --uid 1001 nestjs \
    && mkdir -p /app/storage \
    && chown -R nestjs:nestjs /app
USER nestjs

EXPOSE 3000
CMD ["node", "dist/main.js"]

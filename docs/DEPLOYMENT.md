# Deployment

Two independent deploys: the **frontend** (Angular, static build) on
Vercel, and the **backend** (NestJS + Postgres) on your VPS, behind Caddy
for HTTPS. They talk to each other over the public internet via HTTPS +
CORS — there's no shared network between them.

## Why this split

Vercel is free/cheap and scales itself for a static SPA (no SSR is
configured — `ng build` output is plain files); no reason to spend the
VPS's limited CPU/RAM serving JS bundles. The VPS's job is just the API +
its database.

**Target VPS: 1 CPU / 4GB RAM, shared with the CRM (priority app, runs
natively, not dockerized).** Every choice below is made to protect that:
the SGD stack runs in containers with hard memory/CPU ceilings
(`docker-compose.prod.yml`'s `mem_limit`/`cpus` — kernel-enforced, not a
suggestion), and its own Postgres instance never touches the CRM's
(separate container, separate data volume, not exposed on the host's
5432 at all — the two Postgres processes never know about each other).
Budget: ~1GB RAM / 0.9 CPU ceiling for the whole SGD stack (db + api +
Caddy), leaving 3GB+ and most of the core for the CRM + OS. See the
comment at the top of `docker-compose.prod.yml` for the per-service split.

Docker was chosen over installing Node/Postgres natively alongside the CRM
specifically *because* the CRM already runs natively there: a second native
Postgres instance on the same box means juggling ports, data directories,
and memory tuning by hand across two unrelated apps sharing one systemd/
process-table namespace — easy to get subtly wrong in a way that affects
the CRM. A container gives each SGD process (app + its Postgres) a hard,
kernel-enforced resource ceiling and its own isolated Postgres data
directory with a single command to remove — with zero risk of ever
touching what the CRM already has running.

## One-time VPS setup

1. **Install Docker** (official convenience script, works on Debian/
   Ubuntu):
   ```bash
   curl -fsSL https://get.docker.com | sh
   sudo usermod -aG docker $USER   # log out/in after this
   ```
2. **DNS**: in your domain registrar, add an **A record** —
   `api.<your-domain>.io` → the VPS's public IP. Wait for it to resolve
   (`dig api.<your-domain>.io` or just `ping`) before starting Caddy, or
   the first Let's Encrypt certificate request will fail and retry.
3. **Firewall**: open **80** and **443** (Caddy needs both — 80 for the
   Let's Encrypt HTTP-01 challenge and the HTTP→HTTPS redirect, 443 for
   real traffic). If the CRM already listens on other ports, leave those
   untouched — this doesn't touch anything but 80/443.
4. **Clone the backend repo** onto the VPS (a dedicated deploy directory,
   not inside the CRM's own directory):
   ```bash
   git clone <backend-repo-url> /opt/sgd-montalvo-backend
   cd /opt/sgd-montalvo-backend
   ```

## First deploy

1. **Secrets** — copy and fill in both templates (never commit the real
   files; `.gitignore` already excludes every `.env*` except the
   `.example` ones):
   ```bash
   cp .env.db.example .env.db
   cp .env.production.example .env.production
   ```
   - `.env.db`: pick a real `POSTGRES_PASSWORD`.
   - `.env.production`: `DATABASE_URL`'s user/password/db name **must
     match** `.env.db` exactly (Compose doesn't cross-link the two files).
     Generate `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET` with
     `openssl rand -base64 48` each (different value for each), set
     `CORS_ORIGIN` to your real Vercel URL, and set a strong
     `SEED_ADMIN_PASSWORD`.
2. **Caddyfile**: replace `api.REPLACE-WITH-YOUR-DOMAIN.io` with your real
   subdomain from step 2 above.
3. **Build and start everything**:
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```
4. **Run migrations, then seed** (one-off commands against the running
   `api` container — its image keeps the full `node_modules`, including
   the `prisma` CLI, specifically so this works without a separate image):
   ```bash
   docker compose -f docker-compose.prod.yml exec api npx prisma migrate deploy
   docker compose -f docker-compose.prod.yml exec api npx prisma db seed
   ```
5. **Verify**: `curl https://api.<your-domain>.io/api/health` should
   return `{"data":{"status":"ok", ...}}`. Check Caddy actually got a real
   certificate (no browser warning) — if not, check
   `docker compose -f docker-compose.prod.yml logs caddy` for the ACME
   challenge failure (almost always DNS not resolved yet, or 80/443
   blocked).

## Frontend (Vercel)

1. Before deploying, edit `frontend/src/environments/environment.production.ts`
   — replace the placeholder `apiUrl` with your real
   `https://api.<your-domain>.io/api` (must be `https://`: this is a PWA,
   a service worker will not register over plain HTTP, and the browser
   blocks the request as mixed content from an HTTPS page anyway).
2. Import the `frontend/` repo into Vercel (or push to the branch it's
   already tracking) — `vercel.json` at the repo root already sets the
   build command, output directory (`dist/frontend/browser`, this
   project's Angular build output — not Vercel's generic Angular default),
   and the SPA rewrite (client-side routing needs every path to fall back
   to `index.html`).
3. No environment variables need setting in the Vercel dashboard — the API
   URL is baked in at build time via `fileReplacements` (see
   `angular.json`'s `production` configuration), not read from
   `process.env` at runtime.

## Updating after the first deploy

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec api npx prisma migrate deploy
```
(`migrate deploy` is a no-op if there's nothing new to apply — safe to run
on every deploy, same as `prisma/seed.ts`'s own idempotency.) The frontend
redeploys itself on Vercel automatically on every push, per its own
project settings there.

## What's *not* covered here (do before this is handling real patient
documents, not before a first test deploy)

- **Backups.** Neither the SGD Postgres volume nor the uploaded-documents
  volume (`sgd_montalvo_prod_storage`, see
  [ADR 0004](./adr/0004-file-storage.md) — local disk, not S3) is backed
  up by anything in this setup. At minimum: a nightly cron
  `docker compose exec db pg_dump ... | gzip > backup.sql.gz` plus copying
  the storage volume's contents, both shipped somewhere off this VPS (a
  single-disk VPS failure with no offsite backup is total data loss).
- **Monitoring/alerting** — nothing here tells you if the `api` or `db`
  container is repeatedly restarting (`restart: unless-stopped` will keep
  trying forever, silently, if something's actually broken).
- **A staging environment** — this is a single production deploy; there's
  no separate environment to test a risky migration against first.

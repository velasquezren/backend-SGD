# ADR 0001 — Database & ORM: PostgreSQL + Prisma 7

**Status:** Accepted (2026-08-27)

## Context

The backend needs a relational store for departments/roles/permissions/users
now, and documents (with metadata, versions, department scoping) soon.
Data integrity (foreign keys, transactions) matters more than flexibility —
this is clinic operational data.

## Decision

- **PostgreSQL** as the database engine.
- **Prisma** as the ORM, pinned to **`7.10.0`** (not the `latest` npm
  dist-tag, which resolved to `8.0.0-rc.12` — a pre-release with a
  completely different CLI). Always check `npm view prisma dist-tags` and
  prefer the `prev`/last stable tag over blindly trusting `latest` for this
  package until Prisma 8 is actually stable.
- Prisma 7 removed the bundled Rust query engine and the `url` field inside
  `schema.prisma`'s `datasource` block. Two separate, intentionally
  disconnected paths now provide the connection string:
  - **The CLI** (`prisma migrate`, `prisma studio`, `prisma db seed`) reads
    it from `prisma.config.ts` (`datasource.url`).
  - **The running app** builds its own connection via a driver adapter:
    `PrismaService` constructs `new PrismaPg({ connectionString })` from
    `ConfigService` and passes it to `super({ adapter })`. See
    `src/database/prisma/prisma.service.ts`.
- Local dev: `prisma migrate dev` needs a **shadow database**, which needs
  `CREATEDB` on the app's Postgres role. `docker-compose.yml` provides a
  disposable local Postgres for this; if you use a native install instead,
  grant `CREATEDB` to whatever role owns `DATABASE_URL`.

## Consequences

- `schema.prisma`'s `datasource db` block only has `provider = "postgresql"`
  — do not add `url` back, it will fail validation (P1012) under Prisma 7.
- Any script/tool that needs a raw Prisma connection (seed, one-off scripts)
  must build its own `PrismaPg` adapter the same way `PrismaService` does —
  see `prisma/seed.ts` for the pattern.
- Upgrading to Prisma 8 once it's stable is a deliberate, tested migration,
  not an incidental `npm update` — re-read the v8 migration guide first.

## Alternatives considered

- **TypeORM**: more "batteries included" Nest integration, but weaker
  compile-time type safety and a less predictable migration story than
  Prisma. Rejected.
- **MySQL/MariaDB**: no strong reason to prefer it here; Postgres's stricter
  typing and constraint handling fit clinical/document data better.

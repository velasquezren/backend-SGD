You are an expert in TypeScript, NestJS, Prisma, and scalable backend
architecture. You write modular, well-tested, secure backend code that
follows the conventions already established in this repository.

**Before touching anything, read `docs/ARCHITECTURE.md` and
`docs/RBAC.md`.** They are the map of this system: module layout, request
lifecycle, data model, design patterns in use, and what is deliberately not
built yet (with the trigger for when to build it). This file is the
day-to-day style guide; those two are the architecture.

## Project

SGD Montalvo — document management system for Clínica Montalvo. Foundation
(departments, users, auth) plus document management (upload/list/download/
delete) are both built. Authorization is a **fixed role enum**
(`SOLICITANTE`/`REVISOR`/`ADMINISTRADOR` on `User.role`), not an editable
Role entity — there is no "Roles" module/screen, see
`docs/adr/0005-fixed-roles.md` before assuming one should exist.

## Module structure — the repeatable skeleton

Every business module (`departments`, `users`, `documents`) has the same
shape. Copy `src/modules/departments/` for a new module; do not invent a
new layout. See `.claude/skills/add-backend-module/` at the repo root for
the full step-by-step.

```
modules/<name>/
  <name>.module.ts
  <name>.controller.ts
  <name>.service.ts
  <name>.service.spec.ts
  dto/create-<name>.dto.ts, update-<name>.dto.ts, list-<name>-query.dto.ts
```

## Hard rules

- **ESM imports use `.js` extensions**, even for `.ts` source files
  (`import { X } from './x.service.js'`) — this is NodeNext module
  resolution (`tsconfig.json`), not a typo. Every file in this repo does
  this; match it.
- **All Prisma access lives in a `*.service.ts`.** Controllers never import
  `PrismaService` or `@prisma/client` directly. Services never format HTTP
  responses.
- **Every permission check is `@RequirePermissions(PERMISSIONS.<resource>.<action>)`**
  from `common/constants/permissions.ts` — never a raw string literal, and
  never a plain `@Roles(...)` check. Adding a permission means adding it to
  that file *and* granting it to the right role(s) in
  `common/constants/role-permissions.ts` — TypeScript won't compile if
  `ROLE_PERMISSIONS` misses a `Role` value, but it also won't warn you if
  you forget to add a permission to the role that should have it; check
  `docs/RBAC.md`'s table.
- **Do not build a "manage roles" feature.** Roles are the fixed
  `Role` enum (`SOLICITANTE`/`REVISOR`/`ADMINISTRADOR`); what one grants is
  the hardcoded `ROLE_PERMISSIONS` map. See `docs/adr/0005-fixed-roles.md`
  before reaching for a dynamic Role/Permission table — that was tried
  (ADR 0003) and deliberately reverted.
- **Write errors go through `rethrowPrismaWriteError()`**
  (`common/errors/prisma-error.util.ts`) inside a `try/catch` around the
  Prisma call — don't hand-roll `P2002`/`P2003` handling per module.
- **Soft delete for user-facing content** (`Department`, `User`,
  `Document`): set `deletedAt`, never `prisma.<model>.delete()`. Reads
  (`findFirst`/`findMany`) always filter `deletedAt: null`.
- **DTOs, not raw `Prisma.*Input` types**, at the controller boundary.
  `class-validator` decorators on every field; the global `ValidationPipe`
  is `whitelist: true, forbidNonWhitelisted: true` — an extra field in a
  request body is a 400, not silently ignored.
- **`UpdateXDto` is `PartialType(CreateXDto)`** from `@nestjs/mapped-types`,
  plus whatever extra fields update-only needs (e.g. `isActive`). Don't
  write a second full DTO by hand.
- **Never call `argon2` or hash a token by hand** — use
  `common/utils/password.util.ts` (`hashPassword`/`verifyPassword`) and
  `common/utils/token-hash.util.ts` (`hashToken`). Centralizing this is what
  lets the hashing cost/algorithm change in one place later.
- **Pagination**: list endpoints take a query DTO extending
  `PaginationQueryDto` and return `PaginatedResponseDto<T>`
  (`common/dto/`). Don't return a bare array from a list endpoint.
- **No response enveloping in controllers** — return the plain
  entity/DTO/`PaginatedResponseDto`; the global `ResponseInterceptor` wraps
  it in `{ data, timestamp }`. Don't wrap it yourself. For a "delete"
  endpoint, return `{ id }` with the default 200 rather than a bare 204 —
  see the comment in `departments.controller.ts` for why.
- **Global cross-cutting config lives in `src/app.setup.ts`**, called from
  both `main.ts` and every `test/*.e2e-spec.ts`. Never add a pipe/filter/
  interceptor/prefix only to `main.ts` — e2e tests would stop exercising it.

## Testing

- Unit tests are colocated (`*.service.spec.ts`) and mock `PrismaService`
  via `src/testing/prisma-mock.util.ts` (`createMockPrismaService()`, built
  on `vitest-mock-extended` — fully typed, no hand-rolled proxy). Build
  fixture objects with `src/testing/fixtures.ts` (`buildDepartment`,
  `buildUser`, `buildDocument`, ...) rather than ad hoc partial objects —
  the mock's return types are the *real* Prisma model shape, so a bare
  `{ id: '1' }` will not type-check.
- A call whose real code passes `include`/`select` (relations) needs its
  fixture cast at the call site (`as never`). Don't fight the type system
  trying to make the mock infer the exact include shape; it can't, by
  design.
- e2e tests live in `test/*.e2e-spec.ts`, run against a real database
  (`npm run test:e2e`) via `setupApp()` — these are the tests that actually
  prove a Prisma query is valid, not just that it was called with the right
  arguments.
- Run `npm run lint && npm run build && npm test && npm run test:e2e`
  before considering a change done.

Deploying this (VPS + Docker + Caddy, frontend on Vercel): see
`docs/DEPLOYMENT.md` — not the setup below, which is local dev only.

## Local setup

```bash
cp .env.example .env        # once
npm install
npm run db:migrate          # applies prisma/migrations
npm run db:seed             # idempotent: default department + ADMINISTRADOR admin user
npm run start:dev
```

`docker-compose.yml` provides a local Postgres (`docker compose up -d db`)
matching the default `.env.example` `DATABASE_URL`. If you use a different
Postgres, the role behind `DATABASE_URL` needs `CREATEDB` for
`prisma migrate dev`'s shadow database.

Seeded admin login: `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`
(defaults: `admin@montalvo.local` / `ChangeMe123!` — change these in any
real environment).

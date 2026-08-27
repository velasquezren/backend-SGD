# Architecture — SGD Montalvo Backend

> Read this file first in any new session (human or AI). It is the map of
> the whole backend. If something here ever disagrees with the code, the
> code wins — fix this file in the same change.

## 1. What this is

The backend for Clínica Montalvo's document management system (SGD):
departments, users (with a fixed role — Solicitante/Revisor/Administrador,
see [ADR 0005](./adr/0005-fixed-roles.md)), authentication, and document
management (upload/list/download/delete). No versioning or full-text
search yet — see [§8 Deferred work](#8-deferred-work-see-adrs).

## 2. Stack

| Concern         | Choice                                   | Why (ADR)                                  |
| ---------------- | ----------------------------------------- | ------------------------------------------- |
| Framework        | NestJS 12 (Express), ESM/NodeNext, TS 6  | Pre-existing scaffold                        |
| Database         | PostgreSQL 16+                            | [ADR 0001](./adr/0001-database-and-orm.md) |
| ORM              | Prisma 7 (`@prisma/adapter-pg` driver)    | [ADR 0001](./adr/0001-database-and-orm.md) |
| Auth             | JWT access + refresh, argon2id passwords | [ADR 0002](./adr/0002-auth-strategy.md)    |
| Authorization    | Resource:action permissions, fixed role enum | [ADR 0003](./adr/0003-permissions-model.md) (permission strings) + [ADR 0005](./adr/0005-fixed-roles.md) (fixed roles, current) |
| File storage      | Local disk, behind a `FileStorage` interface | [ADR 0004](./adr/0004-file-storage.md)  |
| Validation       | class-validator / class-transformer      | Nest idiomatic                               |
| Tests            | vitest (unit, colocated) + supertest (e2e, `test/`) | Pre-existing scaffold             |
| Lint/format      | oxlint, prettier                          | Pre-existing scaffold                        |

## 3. Module map

```mermaid
graph TD
    App[AppModule] --> Config[ConfigModule .isGlobal]
    App --> Prisma[PrismaModule .Global]
    App --> Auth[AuthModule]
    App --> Users[UsersModule]
    App --> Departments[DepartmentsModule]
    App --> Folders[FoldersModule]
    App --> Documents[DocumentsModule]
    Auth --> Users
    Users --> Prisma
    Departments --> Prisma
    Folders --> Prisma
    Documents --> Prisma
    Documents --> FileStorage[FileStorage local disk]
```

Five feature modules — there is no `RolesModule`/`PermissionsModule`;
a user's role is a plain enum field, and what it grants is a hardcoded map
(`common/constants/role-permissions.ts`), not something with its own
module/table/API. See [ADR 0005](./adr/0005-fixed-roles.md).

`PrismaModule` is `@Global()` — every module injects `PrismaService` directly,
none of them import `PrismaModule` explicitly. `AuthModule` is the only
module that imports another feature module (`UsersModule`), to look up
credentials; nothing imports `AuthModule` back, so there is no cycle.

## 4. Request lifecycle

```mermaid
sequenceDiagram
    participant C as Client
    participant P as ValidationPipe (global)
    participant G1 as JwtAuthGuard
    participant G2 as PermissionsGuard
    participant Ctrl as Controller
    participant Svc as Service
    participant DB as PrismaService

    C->>P: HTTP request
    P->>G1: parsed + validated DTO
    G1->>G1: @Public()? skip. Else verify JWT -> request.user
    G1->>G2: next()
    G2->>G2: @RequirePermissions()? check request.user.permissions
    G2->>Ctrl: next()
    Ctrl->>Svc: delegate
    Svc->>DB: prisma.<model>.<op>()
    DB-->>Svc: result / Prisma error
    Svc-->>Ctrl: domain result or NestJS HttpException
    Ctrl-->>C: via ResponseInterceptor { data, timestamp } or HttpExceptionFilter { statusCode, error, message, ... }
```

Everything cross-cutting (prefix, CORS, pipes, filter, interceptor) is wired
in **one place**: `src/app.setup.ts`. `main.ts` (real server) and every
`test/*.e2e-spec.ts` call it — never add a global concern only to `main.ts`.

Guard order is registration order of the `APP_GUARD` providers in
`app.module.ts`: `JwtAuthGuard` always runs before `PermissionsGuard`.

## 5. Design patterns used (and where)

| Pattern                     | Where                                                                 |
| ---------------------------- | ---------------------------------------------------------------------- |
| Module (DI)                  | One Nest module per bounded context, `src/modules/*`                  |
| Guard chain / Chain of Responsibility | `common/guards/jwt-auth.guard.ts` → `common/guards/permissions.guard.ts` |
| Strategy                     | `modules/auth/strategies/jwt.strategy.ts` (Passport)                  |
| Decorator                    | `common/decorators/{current-user,require-permissions,public}.decorator.ts` |
| DTO + Pipe                   | Every `dto/*.dto.ts` + global `ValidationPipe`                        |
| Global exception filter      | `common/filters/http-exception.filter.ts`                             |
| Interceptor                  | `common/interceptors/response.interceptor.ts`                         |
| Soft delete                  | `deletedAt` on `Department`/`User`/`Document`/`Folder` (never hard-deleted) |
| Composite (self-referencing tree) | `Department.parent`/`children` and `Folder.parent`/`children` — same shape, reused rather than inventing a second pattern |
| Idempotent seed              | `prisma/seed.ts` — safe to run on every deploy                        |
| Shared error mapping         | `common/errors/prisma-error.util.ts` (`rethrowPrismaWriteError`)      |
| Fixed enum + hardcoded map (not a DB-driven rule table) | `Role` enum + `common/constants/role-permissions.ts` — see [ADR 0005](./adr/0005-fixed-roles.md) for when this is the right call vs. a dynamic table |

## 6. Data model

```mermaid
erDiagram
    Department ||--o{ Department : "parent (self)"
    Department ||--o{ User : "has"
    User ||--o{ RefreshToken : "issues"
    Department ||--o{ Document : "scopes"
    User ||--o{ Document : "uploads"
    Folder ||--o{ Folder : "parent (self)"
    Department ||--o{ Folder : "scopes (display only)"
    Folder ||--o{ Document : "organizes"
```

`User.role` is a `Role` enum column (`SOLICITANTE | REVISOR | ADMINISTRADOR`)
— not a relation, so it doesn't appear as a box in this diagram. See
`prisma/schema.prisma` — every model has a doc-comment explaining *why*,
not just its fields. Read it, don't just skim the migration SQL.

`Folder.departmentId` is purely informational display context (e.g. "this
is Radiología's folder tree") — like `Document.departmentId`, it carries no
access-control meaning; see [ADR 0005](./adr/0005-fixed-roles.md)'s
"Explicitly deferred" section for the attribute-based-visibility work this
is deliberately not doing yet.

Conventions:
- IDs are UUIDs.
- Business entities a user can delete (`Department`, `User`, `Document`,
  `Folder`) use **soft delete** (`deletedAt`), never `DELETE`. `Folder`
  deletion re-parents its children to the deleted folder's own parent first
  (`FoldersService.remove`) so they're never orphaned under a hidden row.
- Every write path that can hit a Prisma unique/FK constraint goes through
  `rethrowPrismaWriteError()` — one place maps `P2002`/`P2003` to
  `ConflictException`/`BadRequestException`.

## 7. How every module is built (the repeatable skeleton)

`departments` is the reference implementation — copy its shape for any new
module. See the Claude Code skill `.claude/skills/add-backend-module/` at
the repo root for the exact step-by-step checklist (used to add
`departments`/`users`/`documents`/`folders` themselves). Note `users` and
`documents` deviate from the pure skeleton in module-specific ways
(documents: file upload/download; users: `role` is a plain enum field, not
a relation) — read those modules directly rather than assuming 1:1.
`folders` deviates in one way: `GET /folders` is unpaginated (see
`ListFoldersQueryDto`'s doc-comment) since the frontend needs the full tree
to render breadcrumbs/subfolders.

```
modules/<name>/
  <name>.module.ts
  <name>.controller.ts        # @RequirePermissions() per route
  <name>.service.ts           # all Prisma access, all error mapping
  <name>.service.spec.ts       # unit tests, PrismaService mocked (see testing/)
  dto/
    create-<name>.dto.ts
    update-<name>.dto.ts       # PartialType(CreateDto)
    list-<name>-query.dto.ts   # extends PaginationQueryDto
```

## 8. Deferred work (see ADRs)

Not built yet, deliberately, to keep phase 1 small. Each has a documented
trigger for when to revisit — do not build these speculatively:

- **Document versioning / replacing a file in place** — today, changing a
  document's file means delete + re-upload; there is no version history.
  See the `Document` model's doc-comment and [ADR 0004](./adr/0004-file-storage.md).
- **Full-text search over document content** — `documents:read` filters by
  `title` only (`ilike`), never file contents.
- **S3-compatible storage** — local disk today; [ADR 0004](./adr/0004-file-storage.md)
  names the exact trigger for swapping in `S3FileStorageService`.
- **Attribute-based rules** (e.g. "read only documents in my own
  department") — today permissions are role-only, not scoped by data. See
  [ADR 0005](./adr/0005-fixed-roles.md).
- **Per-department role scoping** ("Revisor, but only within Radiología")
  — a user has one role + one department, not a role scoped to a
  department. See ADR 0005's "Consequences" for what a `departmentId`
  already gives you without this.
- **A fourth role / custom roles** — deliberately not built; see
  `docs/RBAC.md` § "Why isn't there a 4th role".
- **Audit log module** — who changed what, when. `createdAt`/`updatedAt`
  exist on every model as the minimum; a dedicated append-only audit trail
  is not built yet.
- **CQRS, multi-tenant** — not warranted at this scale; would add real
  complexity for no current benefit (YAGNI).

## 9. Local development

```bash
# 1. Postgres running locally (adjust to your setup), matching .env
# 2. cp .env.example .env   # already done if you're reading this after setup
npm install
npm run db:migrate     # applies prisma/migrations, generates the client
npm run db:seed        # idempotent: default department + ADMINISTRADOR admin user
npm run start:dev
```

`docker-compose.yml` at the backend root brings up a local Postgres if you'd
rather not install it natively — `docker compose up -d db`.

### macOS + Homebrew Postgres, without Docker

If `docker`/`docker compose` isn't available and you're using a native
`brew install postgresql@17` instead, two environment-specific gotchas seen
on this machine:

- `brew services start postgresql@17` can crash with
  `undefined method 'stop_timeout'` (a bug in that Homebrew install). Start
  the server directly instead:
  ```bash
  pg_ctl -D /opt/homebrew/var/postgresql@17 -l /tmp/postgresql17.log start
  ```
- That can then fail with `FATAL: postmaster became multithreaded during
  startup` — a known macOS locale issue. Fix: prefix with `LC_ALL=C`:
  ```bash
  LC_ALL=C pg_ctl -D /opt/homebrew/var/postgresql@17 -l /tmp/postgresql17.log start
  ```
- First-time setup of the `sgd`/`sgd_montalvo` role+db to match
  `.env.example`'s `DATABASE_URL` (adjust if you changed it):
  ```sql
  CREATE ROLE sgd LOGIN PASSWORD 'sgd' CREATEDB;
  CREATE DATABASE sgd_montalvo OWNER sgd;
  ```
  (`CREATEDB` is required — `prisma migrate dev` needs it for the shadow
  database, see [ADR 0001](./adr/0001-database-and-orm.md).)

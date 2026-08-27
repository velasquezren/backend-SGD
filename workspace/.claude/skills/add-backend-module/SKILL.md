---
name: add-backend-module
description: Step-by-step checklist for adding a new business module (like documents, or any future resource) to the SGD Montalvo NestJS backend, following the exact pattern used by departments/users/documents. Use whenever asked to add a new backend resource/module/entity, a new Prisma model with a CRUD API, or a new permission-gated endpoint group.
---

# Add a backend module — SGD Montalvo

Read `backend/docs/ARCHITECTURE.md` and `backend/docs/RBAC.md` first if you
haven't already this session — this skill assumes that context.
`backend/src/modules/departments/` is the reference implementation; when in
doubt, open it and match its shape exactly rather than improvising a new
one.

(This is the workspace-root mirror of the same skill inside `backend/.claude/skills/`,
for sessions working across both `backend/` and `frontend/` — paths here
are prefixed with `backend/`; the in-repo copy uses paths relative to
`backend/` itself.)

Roles are a **fixed enum** (`SOLICITANTE`/`REVISOR`/`ADMINISTRADOR`), not an
editable entity — see `backend/docs/adr/0005-fixed-roles.md`. Adding a
module never means touching a "roles" screen or table; it means deciding
which of the three fixed roles get the new permissions, in step 2 below.

## Checklist

1. **Prisma model.** Add it to `backend/prisma/schema.prisma`, with a
   doc-comment explaining *why* each non-obvious field/relation exists (not
   just what it is — match the existing models' comment style). Decide:
   - Soft delete (`deletedAt`) — the default for user-facing content
     someone can delete and history matters (matches `Department`, `User`,
     `Document`).
   - `createdAt`/`updatedAt` on everything.
   Since `prisma migrate dev` needs an interactive TTY it doesn't have in
   this environment, hand-write the migration SQL into a new
   `backend/prisma/migrations/<timestamp>_<name>/migration.sql` (timestamp
   format `YYYYMMDDHHmmss`, `date -u +%Y%m%d%H%M%S`) and apply it with
   `npx prisma migrate deploy` (non-interactive, run from `backend/`), then
   `npx prisma generate`.

2. **Permissions.** Add a resource group to
   `backend/src/common/constants/permissions.ts` (`PERMISSIONS`), e.g.:
   ```ts
   documents: {
     create: 'documents:create',
     read: 'documents:read',
     update: 'documents:update',
     delete: 'documents:delete',
   },
   ```
   Then grant each new permission to whichever of the three roles should
   have it in `backend/src/common/constants/role-permissions.ts`
   (`ROLE_PERMISSIONS`) — TypeScript fails to compile if a `Role` value is
   missing from that map entirely, but it will happily let you forget to
   add one specific permission to one specific role, so double-check
   against the table you're about to write in `backend/docs/RBAC.md`. No
   seed step needed — there's no permission-catalog table anymore.

3. **Module files** under `backend/src/modules/<name>/`, matching
   `departments/` file-for-file:
   - `dto/create-<name>.dto.ts` — `class-validator` decorators on every
     field, no `Prisma.*Input` types leaking into the API surface.
   - `dto/update-<name>.dto.ts` — `PartialType(CreateDto)` from
     `@nestjs/mapped-types`, plus update-only fields (e.g. `isActive`).
   - `dto/list-<name>-query.dto.ts` — `extends PaginationQueryDto`
     (`common/dto/pagination-query.dto.ts`), add filters as needed.
   - `<name>.service.ts` — all Prisma access here. Wrap `create`/`update` in
     `try { ... } catch (error) { rethrowPrismaWriteError(error, { unique, foreignKey }) }`
     (`common/errors/prisma-error.util.ts`). Soft-delete reads always filter
     `deletedAt: null`.
   - `<name>.controller.ts` — one `@RequirePermissions(PERMISSIONS.<name>.<action>)`
     per route, from step 2's constants — never a raw string. List/find-one
     use `.read`; create/update/delete use their own verb. Delete endpoints
     return `{ id }` with default 200 (not a bare 204 — see
     `departments.controller.ts`'s comment for why).
   - `<name>.module.ts` — `controllers`, `providers`, `exports: [<Name>Service]`
     (export the service; another module may need it, the way `AuthModule`
     needs `UsersService`).
   - `<name>.service.spec.ts` — unit tests, `PrismaService` mocked via
     `createMockPrismaService()` (`backend/src/testing/prisma-mock.util.ts`)
     and fixtures from `backend/src/testing/fixtures.ts`. Add a
     `build<Name>()` fixture builder there if one doesn't exist yet,
     mirroring `buildDepartment`. Cover at minimum: create (happy path +
     duplicate → 409), findOne (missing → 404), remove (soft-delete shape).

4. **Wire it up** in `backend/src/app.module.ts`: import `<Name>Module`
   into the `imports` array (alongside `DepartmentsModule`, `UsersModule`, ...).

5. **Document it**:
   - Add the new permissions to the table in `backend/docs/RBAC.md`,
     including which role(s) get them.
   - If the module introduces a genuinely new architectural pattern (not
     just "another CRUD resource"), add a line to
     `backend/docs/ARCHITECTURE.md` §5 (design patterns table) or a new ADR
     under `backend/docs/adr/` — most new modules need neither, they just
     reuse the existing patterns.

6. **Verify** (from `backend/`):
   ```bash
   npm run lint && npm run build && npx tsc -p tsconfig.json --noEmit && npm test && npm run test:e2e
   ```
   Then a manual smoke test against a running server (`npm run start:dev`):
   log in as the seeded ADMINISTRADOR, and as a SOLICITANTE/REVISOR test
   user if the new permissions don't go to every role — hit the new
   endpoints and confirm 200/201 vs 403 matches `backend/docs/RBAC.md`'s
   table.

## Do not

- Do not invent a different file layout "because it's simpler for this one
  module" — consistency across modules is what keeps this codebase
  navigable without re-deriving the pattern every time.
- Do not add a permission as a raw string in a controller "just for now" —
  it must go through `PERMISSIONS` in step 2, always.
- **Do not build a "manage roles" or "manage permissions" feature** as
  part of adding a module, even if it seems convenient. Roles are fixed by
  design — see `backend/docs/adr/0005-fixed-roles.md`. A genuinely new role
  is a deliberate enum + migration + `ROLE_PERMISSIONS` change, reviewed on
  its own, never an incidental part of another module's work.
- Do not build attribute-based rules (e.g. "only documents in my
  department"), per-department role scoping, CQRS, or an audit log module
  as part of "just adding a module" — those are deliberately deferred, see
  `backend/docs/adr/0005-fixed-roles.md` and `backend/docs/ARCHITECTURE.md`
  §8 for the trigger conditions. If the module you're adding seems to need
  one of these, stop and flag it rather than building it inline.

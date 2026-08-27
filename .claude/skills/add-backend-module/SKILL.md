---
name: add-backend-module
description: Step-by-step checklist for adding a new business module (like documents, or any future resource) to the SGD Montalvo NestJS backend, following the exact pattern used by departments/roles/permissions/users. Use whenever asked to add a new backend resource/module/entity, a new Prisma model with a CRUD API, or a new permission-gated endpoint group.
---

# Add a backend module — SGD Montalvo

Read `docs/ARCHITECTURE.md` and `docs/RBAC.md` first if you haven't
already this session — this skill assumes that context. `src/modules/departments/`
is the reference implementation; when in doubt, open it and match its shape
exactly rather than improvising a new one.

(This file assumes your working directory is this `backend/` repo. A
mirror of this skill also lives one level up, at the workspace root, for
sessions working across both `backend/` and `frontend/` — same content,
paths prefixed with `backend/`.)

## Checklist

1. **Prisma model.** Add it to `prisma/schema.prisma`, with a doc-comment
   explaining *why* each non-obvious field/relation exists (not just what
   it is — match the existing models' comment style). Decide:
   - Soft delete (`deletedAt`) if it's user-facing content someone can
     delete and history matters. Hard delete only for configuration-like
     data (like `Role`/`Permission`).
   - `createdAt`/`updatedAt` on everything.
   Run `npm run db:migrate` (prompts for a migration name).

2. **Permissions.** Add a resource group to
   `src/common/constants/permissions.ts` (`PERMISSIONS`), e.g.:
   ```ts
   documents: {
     create: 'documents:create',
     read: 'documents:read',
     update: 'documents:update',
     delete: 'documents:delete',
   },
   ```
   Run `npm run db:seed` — idempotent, adds the new rows to the `permissions`
   table without touching anything else. `SUPER_ADMIN` gets them
   automatically (the seed grants it every catalog permission).

3. **Module files** under `src/modules/<name>/`, matching `departments/`
   file-for-file:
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
     `createMockPrismaService()` (`src/testing/prisma-mock.util.ts`)
     and fixtures from `src/testing/fixtures.ts`. Add a `build<Name>()`
     fixture builder there if one doesn't exist yet, mirroring
     `buildDepartment`. Cover at minimum: create (happy path + duplicate →
     409), findOne (missing → 404), remove (soft-delete shape).

4. **Wire it up** in `src/app.module.ts`: import `<Name>Module` into the
   `imports` array (alongside `DepartmentsModule`, `RolesModule`, ...).

5. **Document it**:
   - Add the new permissions to the table in `docs/RBAC.md`.
   - If the module introduces a genuinely new architectural pattern (not
     just "another CRUD resource"), add a line to `docs/ARCHITECTURE.md` §5
     (design patterns table) or a new ADR under `docs/adr/` — most new
     modules need neither, they just reuse the existing patterns.

6. **Verify**:
   ```bash
   npm run lint && npm run build && npx tsc -p tsconfig.json --noEmit && npm test && npm run test:e2e
   ```
   Then a manual smoke test against a running server (`npm run start:dev`):
   log in as the seeded admin, hit the new endpoints with and without the
   new permission, confirm 200/201 vs 403 as expected.

## Do not

- Do not invent a different file layout "because it's simpler for this one
  module" — consistency across modules is what keeps this codebase
  navigable without re-deriving the pattern every time.
- Do not add a permission as a raw string in a controller "just for now" —
  it must go through `PERMISSIONS` in step 2, always.
- Do not build attribute-based rules (e.g. "only documents in my
  department"), per-department role scoping, CQRS, or an audit log module
  as part of "just adding a module" — those are deliberately deferred, see
  `docs/adr/0003-permissions-model.md` §"Explicitly deferred" for the
  trigger conditions. If the module you're adding seems to need one of
  these, stop and flag it rather than building it inline.

# ADR 0003 — Permissions model: resource:action RBAC, seed-only catalog

**Status:** Superseded by [ADR 0005](./0005-fixed-roles.md) (2026-08-27).
The `resource:action` **permission string** convention described here is
still exactly how permissions work — `PermissionsGuard`,
`@RequirePermissions(...)`, and `common/constants/permissions.ts` are
unchanged. What's superseded is the *editable Role entity* this ADR also
built (`Role`/`Permission`/`RolePermission`/`UserRole` tables, a "Roles"
admin screen) — that's gone, replaced by a fixed `Role` enum with a
hardcoded permission map. Kept below as a real record of why the dynamic
version was built in the first place and what it traded off; read ADR 0005
for the current model.

**Status (original):** Accepted (2026-08-27)

## Context

Need authorization that scales to future modules (documents, and whatever
comes after) without redesigning the guard every time. Considered a purely
role-based model (`@Roles('ADMIN')` checks) vs. a permission-based model.

## Decision

- Permissions are **`"resource:action"` strings**, defined once in
  `src/common/constants/permissions.ts` (`PERMISSIONS`), not free text
  typed into decorators. `@RequirePermissions(PERMISSIONS.departments.create)`
  is a compile-time-checked reference; a typo is a TypeScript error, not a
  silent "this route can never be authorized" bug.
- The **permission catalog is seed-only** (`prisma/seed.ts`, idempotent
  upsert from `ALL_PERMISSIONS`). There is no `POST /permissions` — a
  permission string the guard can check has to exist *before* any role can
  be granted it, so it cannot come from a runtime API call. `PermissionsModule`
  only exposes `GET /permissions` (read the catalog, e.g. to populate a
  role-editing UI).
- **Roles reference permissions**, not the other way around
  (`RolePermission` join table). Checking authorization is always
  "does this user's role set grant this permission", never
  "is this user's role literally X".
- `SUPER_ADMIN` is an `isSystem` role, seeded with every catalog permission.
  System roles are locked against rename/delete/permission-change via the
  API (`RolesService`) — change what they grant by editing `prisma/seed.ts`.

## Consequences

- Adding a new module means adding permissions to the constants file (one
  place), not touching the guard. `PermissionsGuard` has no knowledge of
  what "departments" or "roles" even are — it just compares string sets.
- Every module's controller follows the same
  `@RequirePermissions(PERMISSIONS.<resource>.<action>)` shape — see
  `docs/RBAC.md` and `.claude/skills/add-backend-module/`.

## Explicitly deferred (do not build speculatively — build when the trigger below actually happens)

- **Attribute-based / row-level rules** (e.g. "can read documents only in
  own department"). Today's permissions are flat and global — a user either
  has `documents:read` or doesn't; there's no "but only department X" layer.
  **Trigger to revisit:** when the documents module needs department-scoped
  visibility. Likely next step: either (a) a `department` scope check
  written directly in the relevant service (simplest, if it's only needed
  in 1-2 places), or (b) introduce CASL if scoped rules start repeating
  across 3+ modules. Do not adopt CASL preemptively — it's a real
  complexity/learning-cost increase over the current guard.
- **Per-department role scoping** (role X but only within department Y,
  instead of a role being global to the user). Today `UserRole` has no
  `departmentId`. **Trigger:** a real requirement for someone to be, say,
  "Document Manager in Radiología" but not elsewhere. If/when this happens,
  add an optional `departmentId` to `UserRole` (nullable = global, matching
  today's behavior for existing rows) rather than redesigning the table.
- **CQRS**: no read/write complexity split today justifies it. **Trigger:**
  if a module's read-side query complexity genuinely diverges from its
  write-side (e.g. heavy reporting/search on documents).
- **Multi-tenant** (multiple clinics in one deployment): out of scope
  entirely for now; this is a single-clinic system. Would require rethinking
  nearly every table (a `tenantId` column, scoped uniqueness, etc.) — a
  deliberate future project, not an incremental add.
- **Dedicated audit log module**: `createdAt`/`updatedAt` exist everywhere;
  a real append-only "who changed what" trail does not yet. **Trigger:**
  a compliance/traceability requirement beyond what soft-delete + updatedAt
  already gives.

## Alternatives considered

- **Pure `@Roles('ADMIN', 'MANAGER')` checks**: simpler to write initially,
  but couples every route to a fixed, hard-to-evolve role list and makes
  "give this one team read-only access to departments" require inventing a
  new role for every combination. Rejected in favor of permissions.

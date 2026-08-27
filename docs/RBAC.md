# RBAC — Roles & Permissions

## Model

```
User --(N:N via UserRole)--> Role --(N:N via RolePermission)--> Permission
```

- A **permission** is a `"resource:action"` string, e.g. `departments:create`.
  The full catalog lives in `src/common/constants/permissions.ts`
  (`PERMISSIONS` / `ALL_PERMISSIONS`) — **that file is the single source of
  truth**, not the database. `prisma/seed.ts` reads it to populate the
  `permissions` table; controllers reference it in `@RequirePermissions(...)`.
- A **role** is a named bundle of permissions (`SUPER_ADMIN`,
  `DOCUMENT_MANAGER`, ...). Roles are created/edited through the `/roles`
  API, except `isSystem` roles (seeded, e.g. `SUPER_ADMIN`) which are
  protected: they cannot be renamed, deleted, or have their permission set
  changed via the API — edit `prisma/seed.ts` instead and re-run
  `npm run db:seed`.
- A **user** holds zero or more roles, globally (not scoped per
  department — see [ADR 0003](./adr/0003-permissions-model.md) for when to
  change that) plus exactly one optional `departmentId`.

## How a request gets authorized

1. Login (`POST /auth/login`) flattens the user's roles → permissions into
   a `Set` (deduplicated) and signs them **into the access token**
   (`AuthService.issueTokens`).
2. `JwtStrategy` verifies the token's signature/expiry and trusts its
   payload as-is — **no database call per request**.
3. `PermissionsGuard` compares `@RequirePermissions(...)` on the route
   against `request.user.permissions` (AND semantics: every listed
   permission is required).

**Tradeoff, deliberately accepted:** if you change a user's roles (or a
role's permissions) while they're logged in, they keep the old permission
set until their access token expires (short TTL, `JWT_ACCESS_TTL`, default
15m) or they refresh/re-login (refresh re-fetches roles from the DB — see
`AuthService.refresh`). This is what makes the guard fast (no DB hit on
every request) at the cost of that staleness window. If a use case ever
needs instant revocation, see [ADR 0003](./adr/0003-permissions-model.md)
before reaching for a per-request DB lookup — there are cheaper fixes
(shorter TTL, a revocation list) than making every request hit the DB.

## Current permission catalog

| Resource      | Action         | Key                        | Notes |
| -------------- | -------------- | --------------------------- | ----- |
| departments    | create         | `departments:create`        |       |
| departments    | read           | `departments:read`          |       |
| departments    | update         | `departments:update`        |       |
| departments    | delete         | `departments:delete`        | soft delete |
| roles          | read           | `roles:read`                |       |
| roles          | manage         | `roles:manage`               | create/update/delete a role + assign/revoke its permissions |
| permissions    | read           | `permissions:read`          | catalog is seed-only, no write endpoint |
| users          | create         | `users:create`               |       |
| users          | read           | `users:read`                 |       |
| users          | update         | `users:update`               |       |
| users          | delete         | `users:delete`               | soft delete + revokes refresh tokens |
| users          | assign-roles   | `users:assign-roles`        | `PUT /users/:id/roles` |

`GET /users/me` requires no permission beyond a valid session (any
authenticated user reads their own profile).

## Adding a new permission

1. Add it to the right resource group in
   `src/common/constants/permissions.ts` (or a new group for a new module).
2. Run `npm run db:seed` — idempotent, adds the new row to the catalog
   without touching existing data.
3. Grant it to a role via `PUT /roles/:id/permissions` (or add it to
   `SUPER_ADMIN`'s implicit "all permissions" set in `prisma/seed.ts`,
   which it gets automatically since the seed grants every catalog
   permission to `SUPER_ADMIN`).
4. Use it in a controller: `@RequirePermissions(PERMISSIONS.<resource>.<action>)`.
5. Add a row to the table above.

See `.claude/skills/add-backend-module/` for the full checklist when the
permission belongs to a brand new module, not an existing one.

## Why isn't password change on the `users` endpoint?

`UpdateUserDto` deliberately omits `password` (see its doc-comment). Password
changes are a distinct, self-service flow (needs the *current* password,
belongs under `/auth`, not `/users`) and are out of scope for phase 1 — an
admin cannot silently set another user's password through `PATCH /users/:id`
today. Add `POST /auth/change-password` when this is needed; do not add a
`password` field back onto `UpdateUserDto`.

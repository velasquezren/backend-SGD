# RBAC — Roles & Permissions

## Model

```
User.role (fixed enum) --ROLE_PERMISSIONS map--> Permission[] (fixed strings)
```

- A **permission** is a `"resource:action"` string, e.g. `departments:create`.
  The full catalog lives in `src/common/constants/permissions.ts`
  (`PERMISSIONS` / `ALL_PERMISSIONS`) — that file is the source of truth
  for which permission strings can even exist.
- A **role** is one of exactly three fixed values —
  `SOLICITANTE` / `REVISOR` / `ADMINISTRADOR` — a Postgres enum
  (`Role` in `prisma/schema.prisma`), stored directly as `User.role`.
  **There is no "Roles" screen and no role-editing API.** What each role
  can do is a hardcoded map,
  `ROLE_PERMISSIONS: Record<Role, PermissionKey[]>` in
  `src/common/constants/role-permissions.ts` — changing what a role grants
  is a code change to that file, not a runtime admin action. See
  [ADR 0005](./adr/0005-fixed-roles.md) for why, including the RBAC
  research behind the decision.
- A **user** holds exactly one role, plus one optional `departmentId`.

## The three roles

| Role            | Can do                                                             | Cannot do |
| --------------- | -------------------------------------------------------------------- | --------- |
| `SOLICITANTE`   | Upload documents, read documents, edit document metadata, read the department list (needed for the upload form's picker), create and read folders (organize their own uploads). | Delete documents or folders. Manage departments/users. |
| `REVISOR`       | Read documents, edit document metadata, read the department list, read folders. | Upload or delete documents. Create/edit/delete folders. Manage departments/users. |
| `ADMINISTRADOR` | Everything — full `departments:*`, `users:*`, `documents:*`, `folders:*`, including `documents:delete`. | — |

Deleting a document is **administrator-only regardless of who uploaded
it** — a deliberate compliance choice for a clinic system (see ADR 0005),
not an oversight. New users default to `SOLICITANTE` (the Prisma schema's
`@default`) if `role` is omitted on create.

## How a request gets authorized

1. Login (`POST /auth/login`) looks up `ROLE_PERMISSIONS[user.role]` and
   signs that permission list **into the access token**
   (`AuthService.issueTokens`).
2. `JwtStrategy` verifies the token's signature/expiry and trusts its
   payload as-is — **no database call per request**.
3. `PermissionsGuard` compares `@RequirePermissions(...)` on the route
   against `request.user.permissions` (AND semantics: every listed
   permission is required). This guard has no idea permissions come from a
   fixed map instead of a database — it only ever reads the flattened
   array, same as before ADR 0005.

**Tradeoff, deliberately accepted:** if you change a user's role while
they're logged in, they keep the old permission set until their access
token expires (short TTL, `JWT_ACCESS_TTL`, default 15m) or they
refresh/re-login (refresh re-reads `user.role` from the DB — see
`AuthService.refresh`). This is what makes the guard fast (no DB hit on
every request) at the cost of that staleness window.

## Current permission catalog

| Resource      | Action  | Key                   | Notes |
| -------------- | ------- | ---------------------- | ----- |
| departments    | create  | `departments:create`  | admin only |
| departments    | read    | `departments:read`    | every role |
| departments    | update  | `departments:update`  | admin only |
| departments    | delete  | `departments:delete`  | admin only, soft delete |
| users          | create  | `users:create`        | admin only |
| users          | read    | `users:read`          | admin only |
| users          | update  | `users:update`        | admin only; `role` is just a field on this DTO now |
| users          | delete  | `users:delete`        | admin only, soft delete + revokes refresh tokens |
| documents      | create  | `documents:create`    | solicitante, admin — see [ADR 0004](./adr/0004-file-storage.md) |
| documents      | read    | `documents:read`      | every role; includes `GET /documents/:id/download` |
| documents      | update  | `documents:update`    | solicitante, revisor, admin — metadata only, not the file itself |
| documents      | delete  | `documents:delete`    | admin only |
| folders        | create  | `folders:create`      | solicitante, admin |
| folders        | read    | `folders:read`        | every role |
| folders        | update  | `folders:update`      | admin only |
| folders        | delete  | `folders:delete`      | admin only, soft delete (children are re-parented, not orphaned — see `FoldersService.remove`) |
| audit          | read    | `audit:read`          | admin only. No `create`/`update`/`delete` — rows are written internally by `AuditLogInterceptor`, never through a user-facing route |

`GET /users/me` requires no permission beyond a valid session (any
authenticated user reads their own profile).

`GET /folders` is unpaginated — see `ListFoldersQueryDto`'s doc-comment;
the frontend builds the folder tree client-side from the full list.

## Visibility scoping (documents/folders) — layered on top of the table above

The permission catalog above answers "can this role do this *kind* of
action at all." For `documents`/`folders` there's a second, independent
layer answering "can this *specific* user see/write *this* row" — see
[ADR 0006](./adr/0006-department-scoped-visibility.md) for the full
reasoning, `SharingService`
(`src/modules/sharing/sharing.service.ts`) for the implementation.

- **Read** (`documents:read`/`folders:read`): a row is visible if its
  `departmentId` matches the caller's own, it's directly shared with the
  caller's department or the caller by id (`DocumentShare`/`FolderShare`),
  it's inside a folder that's shared (cascades to all contents,
  arbitrarily deep), or the caller is `ADMINISTRADOR`. A row failing this
  check 404s — never 403 — same as a row that doesn't exist.
- **Write** (`update`/`delete`, and managing a resource's own shares): the
  role permission from the table above is necessary but **not
  sufficient** — the caller must also be in the resource's *owning*
  department (or `ADMINISTRADOR`). A share never satisfies this, by
  design: sharing is read-only. `SharingService.isOwner` is the one place
  this check lives; every mutating method in
  `DocumentsService`/`FoldersService` calls it in addition to
  `@RequirePermissions`.
- `documents:create`/`folders:create` also check the *target folder's*
  ownership when uploading/creating into one (`assertCanWriteToFolder`) —
  read access to a folder via a share doesn't let you put something new
  inside it.
- A `departmentId: null` row (only possible on data created before
  ADR 0006 — new creates require one) is **ADMINISTRADOR-only**, not
  visible to everyone.

## Adding a new permission

1. Add it to the right resource group in
   `src/common/constants/permissions.ts` (or a new group for a new module).
2. Grant it to whichever role(s) should have it in
   `src/common/constants/role-permissions.ts` — TypeScript will refuse to
   compile if `ROLE_PERMISSIONS` doesn't have an entry for every `Role`, so
   there's no silent "this role can do nothing" gap.
3. Use it in a controller: `@RequirePermissions(PERMISSIONS.<resource>.<action>)`.
4. Add a row to the table above.

No seed step, no migration, no admin UI action — that's the point of a
fixed map. See `.claude/skills/add-backend-module/` for the full checklist
when the permission belongs to a brand new module, not an existing one.

## Why isn't password change on the `users` endpoint?

`UpdateUserDto` deliberately omits `password` (see its doc-comment). Password
changes are a distinct, self-service flow (needs the *current* password,
belongs under `/auth`, not `/users`) — an admin cannot silently set another
user's password through `PATCH /users/:id`. This is now built:
`POST /auth/change-password` (`AuthService.changePassword`), requires the
caller's current password, revokes every outstanding refresh token on
success. Do not add a `password` field back onto `UpdateUserDto` as a
shortcut around this.

## Why isn't there a 4th role / a "custom role" feature?

Because nobody has needed one yet, and a fixed enum is the correct default
for a stable, predictable set of job functions (see ADR 0005's sources). If
a real need for a new role shows up, add it deliberately: a new `Role` enum
value, a migration, and an entry in `ROLE_PERMISSIONS` — reviewed like any
other code change. Do not reintroduce an editable `Role` table as a quick
fix; that's a real architectural reversal back to ADR 0003's model and
should be treated as one.

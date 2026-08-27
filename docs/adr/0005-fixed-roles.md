# ADR 0005 — Fixed role enum, not an editable Role entity

**Status:** Accepted (2026-08-27) — supersedes [ADR 0003](./0003-permissions-model.md)

## Context

ADR 0003 built a fully dynamic RBAC layer: an editable `Role` entity, a
seed-only `Permission` catalog, and a checklist UI to assign permissions to
a role. That is correct RBAC in the abstract, but wrong for this system —
the user explicitly did not want a "Roles" screen to manage, wanted the
role a person holds to be an obvious, backend-defined thing, and named the
shape they actually needed: **Solicitante** (requests/uploads),
**Revisor** (reviews), **Administrador**. That is a small, stable,
predictable set of job functions — exactly the case where a dynamic,
admin-editable role system is over-engineering, not rigor.

Before changing anything, this was checked against how document-management
systems and RBAC guides actually recommend building this:

- Separation of duties between a **requester** and an **approver/reviewer**
  role is the standard document-control pattern — not this project's
  invention. ([Zluri](https://www.zluri.com/blog/role-based-access-control),
  [Folderit](https://www.folderit.com/blog/what-is-role-based-access-control-rbac/))
- For small applications with stable, predictable roles, **fixed
  enum-based RBAC is the recommended approach** — dynamic/custom roles are
  for organizations that have outgrown a fixed set, and reaching for that
  complexity early leads to "role explosion" with no offsetting benefit.
  ([Oso — RBAC best practices](https://www.osohq.com/learn/rbac-best-practices),
  [Oso — RBAC vs ABAC](https://www.osohq.com/learn/rbac-vs-abac))

## Decision

- `Role` is now a **Postgres enum** (`SOLICITANTE | REVISOR | ADMINISTRADOR`)
  and a **plain column on `User`** (`role Role @default(SOLICITANTE)`) —
  not a table. The `Role`, `Permission`, `RolePermission`, `UserRole`
  models from ADR 0003 are gone (migration `20260827190907_fixed_roles`).
- What each role can do is a **hardcoded map**,
  `ROLE_PERMISSIONS: Record<Role, PermissionKey[]>` in
  `src/common/constants/role-permissions.ts` — not database rows. There is
  no create/update/delete-a-role feature and there will not be one; a
  fourth role is a code change (add an enum value + a map entry + a
  migration), reviewed like any other code change, not a runtime
  admin action.
- Permission sets (see the file for the authoritative version, summarized
  here):
  - `SOLICITANTE`: `departments:read` (needed for the department picker),
    `documents:create`, `documents:read`, `documents:update`.
  - `REVISOR`: `departments:read`, `documents:read`, `documents:update`.
    No `create` — a reviewer doesn't upload, matching the separation of
    duties above.
  - `ADMINISTRADOR`: every permission, including `documents:delete` and
    all of `departments:*`/`users:*`. **Deleting a document is
    administrator-only for every role** — a deliberate compliance choice
    for a clinic system, not an oversight.
- `PermissionsGuard` and `@RequirePermissions(...)` are **completely
  unchanged** — they only ever consumed a flat `permissions: PermissionKey[]`
  on `request.user`. Only where that array comes from changed (a map
  lookup instead of a DB join). This is the payoff of that original
  design: the enforcement layer never needed to know or care how
  permissions are derived.
- `SafeUser`/`AuthenticatedUser`/`AccessTokenPayload` now carry a single
  `role: Role` instead of `roles: string[]` — this also fixes a real wart
  from ADR 0003: `SafeUser.roles` were role *names*, not ids, which forced
  the frontend to cross-reference a separate role list just to pre-check a
  form. A plain enum field has no such indirection.
- No per-department role scoping (e.g. "Revisor only in Radiología") — the
  user was explicitly unsure this was needed ("no sé... o algo así"). A
  user's existing `departmentId` already expresses "this Revisor belongs to
  Radiología" for display/filtering purposes; a real requirement for
  *enforcing* department-scoped visibility is still deferred, same as it
  was under ADR 0003 — see that ADR's "Explicitly deferred" section, which
  still applies.

## Consequences

- The `roles`/`permissions` frontend screens and backend modules are
  deleted outright, not just hidden — see `docs/RBAC.md`.
- `PUT /users/:id/roles` is gone; a user's role changes via the normal
  `PATCH /users/:id` (it's just a field now).
- Adding a permission to an existing role, or changing what a role can do,
  is a one-line edit to `role-permissions.ts` plus a deploy — no seed
  script, no database write, no admin UI action.
- If a real need for genuinely dynamic, admin-configurable roles shows up
  later (e.g. a customer wants to define their own role), that is a
  deliberate reintroduction of what ADR 0003 built, not a small patch —
  revisit this ADR explicitly rather than bolting custom roles onto the
  fixed enum.

## Alternatives considered

- **Keep ADR 0003's dynamic system, just hide the UI**: rejected — the
  user was clear the complexity itself (not just its visibility) was the
  problem ("no me agrada ver roles ahi... que vengan implicito"), and a
  hidden-but-present dynamic system is still a bigger surface to get wrong
  in the Users module than a fixed enum.
- **Role as a free-text string column**: rejected — an enum gets
  exhaustiveness checking (`ROLE_PERMISSIONS` must cover every `Role`
  value or TypeScript flags it) and database-level validation for free;
  a string invites typos and a role that silently maps to zero permissions.

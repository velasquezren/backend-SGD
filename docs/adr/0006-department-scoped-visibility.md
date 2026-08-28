# ADR 0006 — Department-scoped visibility + explicit sharing

**Status:** Accepted (2026-08-28) — partially supersedes [ADR 0005](./0005-fixed-roles.md)'s
"Explicitly deferred" section on attribute-based rules and per-department
scoping.

## Context

Through the first phase of this project, every permission was role-only:
anyone with `documents:read`/`folders:read` (every role) could see every
document and folder regardless of department. `Document.departmentId`/
`Folder.departmentId` existed purely as display context — ADR 0005 said so
explicitly, and named this as deliberately deferred work.

The user reviewing the deployed app flagged this directly: a clinic
document system should not default to "every department sees every other
department's documents." They confirmed, when asked, that they want real
isolation — a department's documents are visible only to that department
(and `ADMINISTRADOR`) unless explicitly shared with another department or
a specific person — not the attribute-based/row-level rules ADR 0005 had
in mind as a hypothetical future, but a concrete, scoped version of it.

## Decision

- **Ownership**: a `Document`/`Folder`'s `departmentId` is now its owning
  department and gates who can read it. `ADMINISTRADOR` is unaffected —
  always full access. A resource with `departmentId: null` (existing rows
  from before this ADR only — new creates require one, see
  `CreateDocumentDto`/`CreateFolderDto`) is **ADMINISTRADOR-only**, not
  visible to everyone — the safe default for data with an unknown owner.
- **Sharing is read-only, always.** A `DocumentShare`/`FolderShare` grants
  view/download, never update/delete/re-share. Every write path (including
  managing a resource's own shares) requires being in the *owning*
  department — see `SharingService.isOwner`, which every mutating method
  in `DocumentsService`/`FoldersService` calls in addition to the existing
  `@RequirePermissions` role check. This was a deliberate simplification
  over a "shared editor" tier: it answers the actual request (let another
  department *see* something) without a much larger permission matrix.
- **Sharing a folder cascades to everything inside it** — every document
  and every descendant subfolder. Computed by
  `SharingService.getAccessibleFolderIds`, an in-memory walk over the full
  folder list (mirroring `FoldersService.assertNotDescendant`'s existing
  `parentId` walk for cycle prevention), **not** a recursive SQL query or
  a materialized-path column. `ListFoldersQueryDto`'s own doc-comment
  already banks on "a clinic's folder count is small enough to fetch in
  full" for the unpaginated `GET /folders` — this leans on the same
  assumption. Revisit with a real materialized path only if that stops
  being true.
- **No new permission keys.** Sharing reuses `documents:update`/
  `folders:update` (SOLICITANTE/REVISOR/ADMIN and ADMIN-only respectively,
  per `docs/RBAC.md` — unchanged by this ADR) plus the new ownership
  check. A consequence worth naming: `folders:update` was already
  admin-only before this ADR (a SOLICITANTE could create a folder but not
  edit it), so a SOLICITANTE also cannot share a folder they created —
  not a new restriction, the existing one extended consistently.
- **404, not 403, on a resource outside the caller's reach.** Matches
  `AuthService.login`'s existing "don't reveal whether the email exists"
  reasoning — a cross-department document a user can't read looks
  identical to one that doesn't exist.
- **`DocumentShare`/`FolderShare` are two small tables**, each with a real
  `documentId`/`folderId` foreign key (`onDelete: Cascade`) and exactly
  one of `departmentId`/`userId` set (checked in `SharingService`, not a
  DB constraint — this schema has no precedent for one). Not a single
  polymorphic `resourceType`/`resourceId` table like `AuditLog`'s: shares
  are joined on every read for the access check, unlike the audit trail,
  so a real foreign key is worth having.

## Consequences

- Every read path in `DocumentsService`/`FoldersService` (`findAll`,
  `findOne`, `getStats`, `download`) now takes the requesting user and
  filters/checks through `SharingService`. `getStats`'s department
  breakdown is scoped too — otherwise it would leak other departments'
  document *volume* even with the documents themselves hidden.
- **Rollout**: existing documents/folders with `departmentId: null` become
  ADMINISTRADOR-only the moment this ships. No bulk backfill script is
  included — that's a one-time data decision for the clinic's admin to
  make (assign departments, or share explicitly), not something to guess
  at in a migration.
- `CreateDocumentDto`/`CreateFolderDto.departmentId` is now required
  (`UpdateDocumentDto`/`UpdateFolderDto`, being `PartialType`, stay
  optional on edit — you're not forced to resupply it every time).

## Alternatives considered

- **A materialized folder path column** (`path: String[]`) for O(1)
  descendant lookups instead of the in-memory walk. Rejected for now: more
  schema/migration complexity (path maintenance on every move, cycle-safe
  updates) for a scale this project's own `ListFoldersQueryDto` already
  says doesn't need it. Revisit if folder counts grow enough that fetching
  the full list per request becomes a real cost.
- **A generic ACL/`resourceType`+`resourceId` share table.** Rejected —
  see "Decision" above; a real FK beats a loose polymorphic reference for
  a table that's actually joined on the read path.
- **Letting a share grant edit rights** (a "shared editor" concept).
  Rejected as unnecessary complexity for what was actually asked: sharing
  so another department can see something, not co-own it.

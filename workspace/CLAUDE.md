# SGD Montalvo — Document Management System

Sistema de Gestión Documental for Clínica Montalvo. This folder is a
**workspace containing two independent git repositories** — `backend/` and
`frontend/` each have their own `.git`, history, and `CLAUDE.md`. There is
no root git repo and no monorepo tooling; do not assume commands run at
this level affect both.

## Where to go

| You're working on...          | Read first                          |
| ------------------------------ | ------------------------------------ |
| Backend (NestJS/Prisma API)    | `backend/CLAUDE.md`, then `backend/docs/ARCHITECTURE.md` and `backend/docs/RBAC.md` |
| Frontend (Angular)             | `frontend/CLAUDE.md`, `frontend/DESIGN_SYSTEM.md` |

Each of those files is the actual source of truth for its side — this file
only orients between them. If you're picking up this project cold (new
session, memory reset, new contributor), start with the table above, then
the referenced docs, before writing any code.

## Current phase

Departments, users, JWT auth, and document management
(upload/list/download/delete, `backend/src/modules/documents/`) are built,
on both backend and frontend, wired end-to-end. Authorization is a
**fixed role enum** (`SOLICITANTE`/`REVISOR`/`ADMINISTRADOR` on `User.role`)
with a hardcoded permission map — not an editable Role entity, and there is
no "Roles"/"Permisos" screen or module on either side. This was a
deliberate reversal of an earlier dynamic-RBAC version; read
`backend/docs/adr/0005-fixed-roles.md` before assuming a "manage roles"
feature should exist or be re-added.

`backend/docs/adr/` records why each decision was made and what's
deliberately deferred (document versioning, full-text search,
S3-compatible storage, per-department role scoping, a 4th/custom role,
...) — read those before assuming a gap is an oversight rather than a
documented, intentional cut.

Frontend: Angular app with its own design system (`frontend/DESIGN_SYSTEM.md`),
fully wired to the backend API — login, and CRUD screens for every backend
module (departments, users, documents).

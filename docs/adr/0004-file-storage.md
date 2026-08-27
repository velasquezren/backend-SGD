# ADR 0004 — Document file storage: local disk behind an interface

**Status:** Accepted (2026-08-27)

## Context

The `documents` module (`src/modules/documents/`) is the first phase-1 slice
of the actual document-management feature — uploading, storing, listing,
downloading, and soft-deleting files. It needs somewhere to put file bytes.

## Decision

- **Local disk for now**: `LocalFileStorageService`
  (`src/modules/documents/storage/local-file-storage.service.ts`) writes to
  `backend/storage/documents/<uuid><ext>` — gitignored, never committed.
  Simplest thing that works for local dev and a single-instance deployment;
  no infrastructure (bucket, credentials, network round-trip) to stand up
  for phase 1.
- **Behind a 3-method interface** (`FileStorage`:
  `save`/`read`/`delete`, `src/modules/documents/storage/file-storage.ts`),
  injected via a DI token (`FILE_STORAGE`), not a concrete class reference.
  This is a narrow exception to the project's usual "no abstraction until
  it's needed" stance (see `backend/CLAUDE.md`) — justified here because the
  swap is not speculative: local disk storage does not survive a container
  restart and does not work across multiple app instances, so a real
  production deployment will need S3-compatible storage (AWS S3, or
  self-hosted MinIO) essentially on day one of deploying anywhere that
  isn't a single long-lived machine. The interface is the seam for that
  swap — a new `S3FileStorageService implements FileStorage` plus one
  provider binding in `DocumentsModule`, no change to `DocumentsService`.
- **Upload via `multer` memory storage**, not disk storage — the interceptor
  (`DocumentsController.create`) buffers into memory
  (`Express.Multer.File.buffer`) and hands the buffer to `FileStorage.save`,
  so the controller/interceptor never need to know *where* bytes end up.
  20MB size cap (`MAX_DOCUMENT_SIZE_BYTES`) and a MIME-type allowlist (not
  denylist) are enforced in `DocumentsService.create` — deliberately not
  configurable per-request.
- **No versioning, no full-text search, one file per document.** Editing a
  document's file means delete + re-upload, not a new version row. See the
  `Document` model's doc-comment in `prisma/schema.prisma`.
- **Soft delete leaves the physical file on disk.** Reclaiming that space
  is a deliberately separate future concern (a periodic cleanup job that
  sweeps documents past some retention window), not tangled into the
  request path — keeps `DocumentsService.remove` simple and fast.

## Consequences

- Running the backend across multiple instances/containers (horizontal
  scaling, or any PaaS that doesn't guarantee a persistent local disk)
  breaks file storage today. This is the concrete trigger for building
  `S3FileStorageService` — not a "someday", a specific, checkable condition.
- Backing up `backend/storage/` is now a separate operational concern from
  backing up Postgres — document bytes are not in the database.
- `documents:create/read/update/delete` were added to the permission
  catalog (`common/constants/permissions.ts`) the same way every other
  resource was — see `docs/RBAC.md`.

## Alternatives considered

- **Store bytes as a Postgres `bytea` column**: keeps everything in one
  backup/transaction boundary, but bloats the database, complicates
  connection-pooled streaming of large files, and doesn't scale storage
  independently of compute. Rejected for anything beyond tiny files.
- **MinIO from day one**: the "correct" long-term answer, but adds a real
  infrastructure dependency (a running MinIO/S3-compatible service, buckets,
  credentials) before there's a deployment target that needs it. The
  `FileStorage` interface exists specifically so this isn't a rewrite when
  it's actually needed.

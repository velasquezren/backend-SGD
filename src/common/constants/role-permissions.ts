import type { Role } from '@prisma/client';
import { ALL_PERMISSIONS, PERMISSIONS, type PermissionKey } from './permissions.js';

/**
 * The fixed mapping from role to permissions — see
 * docs/adr/0005-fixed-roles.md for why this is a hardcoded map instead of
 * a database table. `AuthService` reads this at login/refresh to build the
 * access token's `permissions` claim; nothing else should reference it
 * (a controller checks a permission via `@RequirePermissions`, never a
 * role directly — see docs/RBAC.md).
 *
 * Keep every `Role` enum value present here — a role with no entry would
 * silently mean "no permissions at all" rather than a compile error, so
 * treat an incomplete map as a bug.
 */
export const ROLE_PERMISSIONS: Record<Role, PermissionKey[]> = {
  // Uploads and reads documents, can fix their own metadata. Cannot
  // delete — see docs/RBAC.md on why deletion is admin-only.
  SOLICITANTE: [
    PERMISSIONS.departments.read, // needed for the department picker on upload
    PERMISSIONS.documents.create,
    PERMISSIONS.documents.read,
    PERMISSIONS.documents.update,
    PERMISSIONS.folders.create, // can organize their own uploads
    PERMISSIONS.folders.read,
  ],
  // Reviews what others uploaded. Read/edit, never create or delete —
  // separation of duties between "who requests" and "who reviews" is a
  // standard document-control pattern, not this project's invention.
  REVISOR: [
    PERMISSIONS.departments.read,
    PERMISSIONS.documents.read,
    PERMISSIONS.documents.update,
    PERMISSIONS.folders.read,
  ],
  // Full access, including the destructive/administrative actions no
  // other role gets (delete a document, manage departments and users).
  ADMINISTRADOR: ALL_PERMISSIONS,
};

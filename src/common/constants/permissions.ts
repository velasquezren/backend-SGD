/**
 * Single source of truth for every permission the API can check. Which
 * *role* gets which of these is a separate, hardcoded concern — see
 * `role-permissions.ts` and docs/adr/0005-fixed-roles.md. This file only
 * defines what a permission string can even be.
 *
 * Adding a permission for a new module: add a `resource: { action: 'resource:action' }`
 * block below, then grant it to the relevant role(s) in `ROLE_PERMISSIONS`.
 * See `.claude/skills/add-backend-module/SKILL.md` for the full checklist.
 */
export const PERMISSIONS = {
  departments: {
    create: 'departments:create',
    read: 'departments:read',
    update: 'departments:update',
    delete: 'departments:delete',
  },
  users: {
    create: 'users:create',
    read: 'users:read',
    update: 'users:update',
    delete: 'users:delete',
  },
  documents: {
    create: 'documents:create',
    read: 'documents:read',
    update: 'documents:update',
    delete: 'documents:delete',
  },
  folders: {
    create: 'folders:create',
    read: 'folders:read',
    update: 'folders:update',
    delete: 'folders:delete',
  },
  /** Read-only — audit log entries are written internally by `AuditLogInterceptor`, never through a user-facing create/update/delete endpoint. */
  audit: {
    read: 'audit:read',
  },
} as const;

type PermissionValues<T> = T extends string ? T : { [K in keyof T]: PermissionValues<T[K]> }[keyof T];

/** Union of every valid `"resource:action"` permission string. */
export type PermissionKey = PermissionValues<typeof PERMISSIONS>;

/** Flat list of every permission that exists. */
export const ALL_PERMISSIONS: PermissionKey[] = Object.values(PERMISSIONS).flatMap(
  (group) => Object.values(group) as PermissionKey[],
);

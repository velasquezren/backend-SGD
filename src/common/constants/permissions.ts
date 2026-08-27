/**
 * Single source of truth for every permission the API can check.
 *
 * - `prisma/seed.ts` iterates this object to populate the `permissions`
 *   table (the catalog is seed-only, see docs/RBAC.md).
 * - Controllers reference these constants in `@RequirePermissions(...)`
 *   instead of raw strings, so a typo is a TypeScript error, not a
 *   silent "nobody can ever be granted this" bug.
 *
 * Adding a permission for a new module: add a `resource: { action: 'resource:action' }`
 * block below, then re-run `npm run db:seed`. See
 * `.claude/skills/add-backend-module/SKILL.md` for the full checklist.
 */
export const PERMISSIONS = {
  departments: {
    create: 'departments:create',
    read: 'departments:read',
    update: 'departments:update',
    delete: 'departments:delete',
  },
  roles: {
    read: 'roles:read',
    manage: 'roles:manage', // create/update/delete a role + assign or revoke its permissions
  },
  permissions: {
    read: 'permissions:read',
  },
  users: {
    create: 'users:create',
    read: 'users:read',
    update: 'users:update',
    delete: 'users:delete',
    assignRoles: 'users:assign-roles',
  },
} as const;

type PermissionValues<T> = T extends string ? T : { [K in keyof T]: PermissionValues<T[K]> }[keyof T];

/** Union of every valid `"resource:action"` permission string. */
export type PermissionKey = PermissionValues<typeof PERMISSIONS>;

/** Flat list, e.g. for the seed script or an admin "list all permissions" view. */
export const ALL_PERMISSIONS: PermissionKey[] = Object.values(PERMISSIONS).flatMap(
  (group) => Object.values(group) as PermissionKey[],
);

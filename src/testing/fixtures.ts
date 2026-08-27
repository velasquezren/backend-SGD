import type { Department, Permission, RefreshToken, Role, User } from '@prisma/client';

/**
 * Builders for fully-shaped Prisma model fixtures, so a spec only spells
 * out the fields it actually cares about — everything else gets a
 * reasonable default. Needed because `vitest-mock-extended`'s
 * `mockResolvedValue` is typed against the *real* Prisma model shape (see
 * `testing/prisma-mock.util.ts`), so a bare `{ id: '1' }` no longer
 * type-checks.
 *
 * These only cover flat/scalar model shapes. A call whose real code path
 * uses `include`/`select` (e.g. a role with its permissions) needs a
 * relation-shaped fixture cast with `as never` at the call site — see
 * `roles.service.spec.ts` for the pattern.
 */
let counter = 0;
function nextId(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}

export function buildDepartment(overrides: Partial<Department> = {}): Department {
  return {
    id: nextId('dept'),
    name: 'Radiología',
    code: 'RAD',
    description: null,
    isActive: true,
    parentId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...overrides,
  };
}

export function buildRole(overrides: Partial<Role> = {}): Role {
  return {
    id: nextId('role'),
    name: 'DOCUMENT_MANAGER',
    description: null,
    isSystem: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

export function buildPermission(overrides: Partial<Permission> = {}): Permission {
  return {
    id: nextId('perm'),
    resource: 'departments',
    action: 'read',
    key: 'departments:read',
    description: null,
    createdAt: new Date(),
    ...overrides,
  };
}

export function buildUser(overrides: Partial<User> = {}): User {
  return {
    id: nextId('user'),
    email: 'user@montalvo.local',
    passwordHash: 'hash',
    firstName: 'Nombre',
    lastName: 'Apellido',
    isActive: true,
    departmentId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...overrides,
  };
}

export function buildRefreshToken(overrides: Partial<RefreshToken> = {}): RefreshToken {
  return {
    id: nextId('rt'),
    userId: nextId('user'),
    tokenHash: 'token-hash',
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
    createdAt: new Date(),
    ...overrides,
  };
}

import type { Department, Document, Folder, RefreshToken, User } from '@prisma/client';

/**
 * Builders for fully-shaped Prisma model fixtures, so a spec only spells
 * out the fields it actually cares about — everything else gets a
 * reasonable default. Needed because `vitest-mock-extended`'s
 * `mockResolvedValue` is typed against the *real* Prisma model shape (see
 * `testing/prisma-mock.util.ts`), so a bare `{ id: '1' }` no longer
 * type-checks.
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

export function buildUser(overrides: Partial<User> = {}): User {
  return {
    id: nextId('user'),
    email: 'user@montalvo.local',
    passwordHash: 'hash',
    firstName: 'Nombre',
    lastName: 'Apellido',
    isActive: true,
    role: 'SOLICITANTE',
    departmentId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...overrides,
  };
}

export function buildDocument(overrides: Partial<Document> = {}): Document {
  return {
    id: nextId('doc'),
    title: 'Historia clínica — consulta inicial',
    description: null,
    fileName: 'historia-clinica.pdf',
    mimeType: 'application/pdf',
    fileSize: 1024,
    storageKey: `${nextId('key')}.pdf`,
    departmentId: null,
    folderId: null,
    uploadedById: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...overrides,
  };
}

export function buildFolder(overrides: Partial<Folder> = {}): Folder {
  return {
    id: nextId('folder'),
    name: 'Radiología 2026',
    parentId: null,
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

import type { DeepMockProxy } from 'vitest-mock-extended';
import { mockDeep } from 'vitest-mock-extended';
import type { PrismaService } from '../database/prisma/prisma.service.js';

/**
 * Fully-typed mock `PrismaService` for unit tests — every model method
 * (`prisma.department.create`, ...) and top-level client method
 * (`prisma.$transaction`) is a real `vi.fn()` with autocomplete and the
 * exact Prisma argument/return types, via `vitest-mock-extended`. Stub only
 * the calls your test exercises, e.g.
 * `prisma.department.findMany.mockResolvedValue([...])`.
 *
 * Not a substitute for e2e tests: this only proves a service calls Prisma
 * the way you expect, not that the query is valid SQL. Pair unit tests
 * here with the e2e flow in `test/*.e2e-spec.ts` against a real database.
 */
export type MockPrismaService = DeepMockProxy<PrismaService>;

export function createMockPrismaService(): MockPrismaService {
  return mockDeep<PrismaService>();
}

import { beforeEach, describe, expect, it } from 'vitest';
import { createMockPrismaService, type MockPrismaService } from '../../testing/prisma-mock.util.js';
import { PermissionsService } from './permissions.service.js';

describe('PermissionsService', () => {
  let service: PermissionsService;
  let prisma: MockPrismaService;

  beforeEach(() => {
    prisma = createMockPrismaService();
    service = new PermissionsService(prisma);
  });

  it('lists the catalog ordered by resource then action', async () => {
    prisma.permission.findMany.mockResolvedValue([]);

    await service.findAll();

    expect(prisma.permission.findMany).toHaveBeenCalledWith({
      orderBy: [{ resource: 'asc' }, { action: 'asc' }],
    });
  });
});

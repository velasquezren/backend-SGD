import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { createMockPrismaService, type MockPrismaService } from '../../testing/prisma-mock.util.js';
import { buildRole } from '../../testing/fixtures.js';
import { RolesService } from './roles.service.js';

describe('RolesService', () => {
  let service: RolesService;
  let prisma: MockPrismaService;

  beforeEach(() => {
    prisma = createMockPrismaService();
    service = new RolesService(prisma);
  });

  describe('remove', () => {
    it('throws NotFoundException for a missing role', async () => {
      prisma.role.findUnique.mockResolvedValue(null);

      await expect(service.remove('missing')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses to delete a system role', async () => {
      prisma.role.findUnique.mockResolvedValue(buildRole({ id: '1', isSystem: true, name: 'SUPER_ADMIN' }));

      await expect(service.remove('1')).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.role.delete).not.toHaveBeenCalled();
    });

    it('deletes a non-system role', async () => {
      const role = buildRole({ id: '1', isSystem: false, name: 'DOCUMENT_MANAGER' });
      prisma.role.findUnique.mockResolvedValue(role);
      prisma.role.delete.mockResolvedValue(role);

      await service.remove('1');

      expect(prisma.role.delete).toHaveBeenCalledWith({ where: { id: '1' } });
    });
  });

  describe('setPermissions', () => {
    it('refuses to change a system role permission set', async () => {
      prisma.role.findUnique.mockResolvedValue(buildRole({ id: '1', isSystem: true, name: 'SUPER_ADMIN' }));

      await expect(service.setPermissions('1', { permissions: ['departments:read'] })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('rejects unknown permission keys before touching the database', async () => {
      prisma.role.findUnique.mockResolvedValue(buildRole({ id: '1', isSystem: false, name: 'DOCUMENT_MANAGER' }));
      prisma.permission.findMany.mockResolvedValue([]); // catalog lookup returns nothing

      await expect(
        service.setPermissions('1', { permissions: ['departments:read'] as never }),
      ).rejects.toMatchObject({ status: 400 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });
});

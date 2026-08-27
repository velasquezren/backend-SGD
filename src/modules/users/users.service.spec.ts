import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { createMockPrismaService, type MockPrismaService } from '../../testing/prisma-mock.util.js';
import { buildUser } from '../../testing/fixtures.js';
import { UsersService } from './users.service.js';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: MockPrismaService;

  beforeEach(() => {
    prisma = createMockPrismaService();
    service = new UsersService(prisma);
  });

  describe('create', () => {
    it('never leaks passwordHash on the returned user', async () => {
      const user = { ...buildUser({ id: '1', email: 'a@b.com', firstName: 'A', lastName: 'B' }), passwordHash: 'super-secret-hash' };
      // `create` is called with `include: { roles: { include: { role: true } } }` in real code,
      // so its resolved value has the extra `roles` relation the base `User` type doesn't — cast accordingly.
      prisma.user.create.mockResolvedValue({ ...user, roles: [{ role: { name: 'SUPER_ADMIN' } }] } as never);

      const result = await service.create({
        email: 'a@b.com',
        password: 'password123',
        firstName: 'A',
        lastName: 'B',
      });

      expect(result).not.toHaveProperty('passwordHash');
      expect(result.roles).toEqual(['SUPER_ADMIN']);
    });

    it('rejects unknown roleIds before hitting the database', async () => {
      prisma.role.count.mockResolvedValue(0);

      await expect(
        service.create({
          email: 'a@b.com',
          password: 'password123',
          firstName: 'A',
          lastName: 'B',
          roleIds: ['11111111-1111-1111-1111-111111111111'],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('throws when the user does not exist', async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expect(service.remove('missing')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('soft-deletes and revokes outstanding refresh tokens atomically', async () => {
      prisma.user.findFirst.mockResolvedValue(buildUser({ id: '1' }));
      prisma.$transaction.mockResolvedValue([{}, {}] as never);

      await service.remove('1');

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: { deletedAt: expect.any(Date), isActive: false },
      });
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: '1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });
});

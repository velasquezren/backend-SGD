import { NotFoundException } from '@nestjs/common';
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
      const user = { ...buildUser({ id: '1', email: 'a@b.com', firstName: 'A', lastName: 'B', role: 'SOLICITANTE' }), passwordHash: 'super-secret-hash' };
      prisma.user.create.mockResolvedValue(user);

      const result = await service.create({
        email: 'a@b.com',
        password: 'password123',
        firstName: 'A',
        lastName: 'B',
      });

      expect(result).not.toHaveProperty('passwordHash');
      expect(result.role).toBe('SOLICITANTE');
    });

    it('passes the requested role straight through to Prisma', async () => {
      prisma.user.create.mockResolvedValue(buildUser({ role: 'REVISOR' }));

      await service.create({
        email: 'a@b.com',
        password: 'password123',
        firstName: 'A',
        lastName: 'B',
        role: 'REVISOR',
      });

      expect(prisma.user.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ role: 'REVISOR' }),
      });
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

  describe('getStats', () => {
    it('fills in every role, including ones with zero users', async () => {
      prisma.user.count.mockResolvedValue(3);
      prisma.user.groupBy.mockResolvedValue([
        { role: 'ADMINISTRADOR', _count: { _all: 1 } },
        { role: 'SOLICITANTE', _count: { _all: 2 } },
      ] as never);

      const stats = await service.getStats();

      expect(stats).toEqual({ total: 3, byRole: { SOLICITANTE: 2, REVISOR: 0, ADMINISTRADOR: 1 } });
    });
  });
});

import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { createMockPrismaService, type MockPrismaService } from '../../testing/prisma-mock.util.js';
import { buildDepartment } from '../../testing/fixtures.js';
import { DepartmentsService } from './departments.service.js';

describe('DepartmentsService', () => {
  let service: DepartmentsService;
  let prisma: MockPrismaService;

  beforeEach(() => {
    prisma = createMockPrismaService();
    service = new DepartmentsService(prisma);
  });

  describe('create', () => {
    it('creates a department', async () => {
      const dto = { name: 'Radiología', code: 'RAD' };
      prisma.department.create.mockResolvedValue(buildDepartment(dto));

      const result = await service.create(dto);

      expect(prisma.department.create).toHaveBeenCalledWith({ data: dto });
      expect(result).toMatchObject(dto);
    });

    it('maps a duplicate code into a 409 ConflictException', async () => {
      const error = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '7.10.0',
        meta: { target: ['code'] },
      });
      prisma.department.create.mockRejectedValue(error);

      await expect(service.create({ name: 'Radiología', code: 'RAD' })).rejects.toMatchObject({
        status: 409,
      });
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when the department does not exist or is soft-deleted', async () => {
      prisma.department.findFirst.mockResolvedValue(null);

      await expect(service.findOne('missing-id')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.department.findFirst).toHaveBeenCalledWith({
        where: { id: 'missing-id', deletedAt: null },
      });
    });
  });

  describe('remove', () => {
    it('soft-deletes instead of hard-deleting', async () => {
      prisma.department.findFirst.mockResolvedValue(buildDepartment({ id: '1' }));
      prisma.department.update.mockResolvedValue(buildDepartment({ id: '1' }));

      await service.remove('1');

      expect(prisma.department.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: { deletedAt: expect.any(Date), isActive: false },
      });
    });
  });
});

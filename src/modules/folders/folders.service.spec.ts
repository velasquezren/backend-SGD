import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildAuthenticatedUser, buildFolder } from '../../testing/fixtures.js';
import { createMockPrismaService, type MockPrismaService } from '../../testing/prisma-mock.util.js';
import { SharingService } from '../sharing/sharing.service.js';
import { FoldersService } from './folders.service.js';

// ADMINISTRADOR by default — see the identical note in documents.service.spec.ts.
const actor = buildAuthenticatedUser({ role: 'ADMINISTRADOR', departmentId: null });

describe('FoldersService', () => {
  let service: FoldersService;
  let prisma: MockPrismaService;

  beforeEach(() => {
    prisma = createMockPrismaService();
    service = new FoldersService(prisma, new SharingService(prisma));
  });

  describe('create', () => {
    it('creates a top-level folder', async () => {
      const dto = { name: 'Radiología', departmentId: 'dept-1' };
      prisma.folder.create.mockResolvedValue(buildFolder(dto));

      const result = await service.create(dto, actor);

      expect(prisma.folder.create).toHaveBeenCalledWith({ data: dto });
      expect(result).toMatchObject(dto);
    });

    it('validates the parent folder exists before creating', async () => {
      prisma.folder.findFirst.mockResolvedValue(null);

      await expect(
        service.create({ name: 'Sub', parentId: 'missing', departmentId: 'dept-1' }, actor),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.folder.create).not.toHaveBeenCalled();
    });

    it('maps a foreign-key violation into a 400 BadRequestException', async () => {
      const error = new Prisma.PrismaClientKnownRequestError('Foreign key constraint failed', {
        code: 'P2003',
        clientVersion: '7.10.0',
      });
      prisma.folder.create.mockRejectedValue(error);

      await expect(service.create({ name: 'Radiología', departmentId: 'dept-1' }, actor)).rejects.toMatchObject({
        status: 400,
      });
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when the folder does not exist or is soft-deleted', async () => {
      prisma.folder.findFirst.mockResolvedValue(null);

      await expect(service.findOne('missing-id', actor)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.folder.findFirst).toHaveBeenCalledWith({ where: { id: 'missing-id', deletedAt: null } });
    });

    it('throws NotFoundException (not forbidden) for a folder outside the caller\'s access', async () => {
      const solicitante = buildAuthenticatedUser({ departmentId: 'dept-1' });
      prisma.folder.findFirst.mockResolvedValue(buildFolder({ id: '1', departmentId: 'dept-2', parentId: null }));
      prisma.folder.findMany.mockResolvedValue([{ id: '1', parentId: null, departmentId: 'dept-2' }] as never);
      prisma.folderShare.findMany.mockResolvedValue([]);

      await expect(service.findOne('1', solicitante)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('update', () => {
    it('rejects a folder becoming its own parent', async () => {
      prisma.folder.findFirst.mockResolvedValue(buildFolder({ id: '1' }));

      await expect(service.update('1', { parentId: '1' }, actor)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.folder.update).not.toHaveBeenCalled();
    });

    it('rejects moving a folder underneath its own descendant', async () => {
      // '1' is being moved under '2', but '2's parent chain leads back to '1'.
      prisma.folder.findFirst.mockImplementation(((args: Prisma.FolderFindFirstArgs) => {
        const id = args.where?.id;
        if (id === '1') return Promise.resolve(buildFolder({ id: '1' }));
        if (id === '2') return Promise.resolve(buildFolder({ id: '2', parentId: '1' }));
        return Promise.resolve(null);
      }) as never);

      await expect(service.update('1', { parentId: '2' }, actor)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.folder.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('soft-deletes and re-parents children to avoid orphaning them under a hidden folder', async () => {
      prisma.folder.findFirst.mockResolvedValue(buildFolder({ id: '1', parentId: 'root' }));
      prisma.$transaction.mockImplementation(((ops: unknown[]) => Promise.resolve(ops)) as never);

      await service.remove('1', actor);

      expect(prisma.folder.updateMany).toHaveBeenCalledWith({
        where: { parentId: '1' },
        data: { parentId: 'root' },
      });
      expect(prisma.folder.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: { deletedAt: expect.any(Date) },
      });
      expect(prisma.$transaction).toHaveBeenCalledOnce();
    });
  });
});

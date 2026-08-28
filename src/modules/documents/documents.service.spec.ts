import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockPrismaService, type MockPrismaService } from '../../testing/prisma-mock.util.js';
import { buildAuthenticatedUser, buildDocument } from '../../testing/fixtures.js';
import { SharingService } from '../sharing/sharing.service.js';
import { DocumentsService } from './documents.service.js';
import type { FileStorage } from './storage/file-storage.js';

// ADMINISTRADOR by default: most of these tests predate department-scoped
// visibility (ADR 0006) and exercise pure upload/CRUD mechanics, not the
// access-control layer — admin sees/can-write-everywhere, so it's the
// baseline that keeps this file's existing intent unchanged. Tests that
// specifically exercise the new scoping override this per-case.
const actor = buildAuthenticatedUser({ role: 'ADMINISTRADOR', departmentId: null });

function fakeFile(overrides: Partial<Express.Multer.File> = {}): Express.Multer.File {
  return {
    fieldname: 'file',
    originalname: 'historia-clinica.pdf',
    encoding: '7bit',
    mimetype: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 fake'),
    size: 13,
    ...overrides,
  } as Express.Multer.File;
}

describe('DocumentsService', () => {
  let service: DocumentsService;
  let prisma: MockPrismaService;
  let fileStorage: { [K in keyof FileStorage]: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    prisma = createMockPrismaService();
    fileStorage = { save: vi.fn(), read: vi.fn(), delete: vi.fn() };
    service = new DocumentsService(prisma, fileStorage as unknown as FileStorage, new SharingService(prisma));
  });

  describe('create', () => {
    it('rejects a request with no file', async () => {
      await expect(service.create(undefined, { title: 'X' } as never, actor)).rejects.toBeInstanceOf(BadRequestException);
      expect(fileStorage.save).not.toHaveBeenCalled();
    });

    it('rejects a disallowed mime type before touching storage', async () => {
      await expect(
        service.create(fakeFile({ mimetype: 'application/x-msdownload' }), { title: 'X' } as never, actor),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(fileStorage.save).not.toHaveBeenCalled();
    });

    it('saves the file then creates the row', async () => {
      fileStorage.save.mockResolvedValue({ storageKey: 'abc.pdf', size: 13 });
      prisma.document.create.mockResolvedValue(buildDocument({ storageKey: 'abc.pdf' }));

      await service.create(fakeFile(), { title: 'Historia clínica', departmentId: 'dept-1' }, actor);

      expect(fileStorage.save).toHaveBeenCalledWith(expect.any(Buffer), 'historia-clinica.pdf');
      expect(prisma.document.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ title: 'Historia clínica', storageKey: 'abc.pdf', uploadedById: actor.id }),
      });
    });

    it('deletes the just-saved file if the database write fails', async () => {
      fileStorage.save.mockResolvedValue({ storageKey: 'abc.pdf', size: 13 });
      prisma.document.create.mockRejectedValue(new Error('db down'));

      await expect(service.create(fakeFile(), { title: 'X' } as never, actor)).rejects.toThrow();
      expect(fileStorage.delete).toHaveBeenCalledWith('abc.pdf');
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when missing or soft-deleted', async () => {
      prisma.document.findFirst.mockResolvedValue(null);
      await expect(service.findOne('missing', actor)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws NotFoundException (not forbidden) for a document outside the caller\'s access — never confirms it exists', async () => {
      const solicitante = buildAuthenticatedUser({ departmentId: 'dept-1' });
      prisma.document.findFirst.mockResolvedValue(buildDocument({ id: '1', departmentId: 'dept-2', folderId: null }));
      prisma.documentShare.findFirst.mockResolvedValue(null);

      await expect(service.findOne('1', solicitante)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('remove', () => {
    it('soft-deletes without touching the file on disk', async () => {
      prisma.document.findFirst.mockResolvedValue(buildDocument({ id: '1' }));
      prisma.document.update.mockResolvedValue(buildDocument({ id: '1' }));

      await service.remove('1', actor);

      expect(prisma.document.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: { deletedAt: expect.any(Date) },
      });
      expect(fileStorage.delete).not.toHaveBeenCalled();
    });

    it('rejects deleting a merely-shared document — a share never grants write access, only the owning department can delete', async () => {
      const solicitante = buildAuthenticatedUser({ departmentId: 'dept-1' });
      prisma.document.findFirst.mockResolvedValue(buildDocument({ id: '1', departmentId: 'dept-1' }));

      await service.remove('1', solicitante); // owner: allowed
      expect(prisma.document.update).toHaveBeenCalled();

      prisma.document.update.mockClear();
      prisma.document.findFirst.mockResolvedValue(buildDocument({ id: '2', departmentId: 'dept-2' }));
      prisma.documentShare.findFirst.mockResolvedValue({ id: 'share-1' } as never); // shared, but not owned

      await expect(service.remove('2', solicitante)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.document.update).not.toHaveBeenCalled();
    });
  });

  describe('getStats', () => {
    it('resolves department names and buckets uploads by day', async () => {
      prisma.document.count.mockResolvedValue(2);
      prisma.document.groupBy.mockResolvedValue([
        { departmentId: 'dept-1', _count: { _all: 2 } },
        { departmentId: null, _count: { _all: 1 } },
      ] as never);
      prisma.department.findMany.mockResolvedValue([{ id: 'dept-1', name: 'Radiología' }] as never);
      const today = new Date();
      prisma.document.findMany.mockResolvedValue([{ createdAt: today }, { createdAt: today }] as never);

      const stats = await service.getStats(actor);

      expect(stats.total).toBe(2);
      expect(stats.byDepartment).toEqual([
        { departmentId: 'dept-1', name: 'Radiología', count: 2 },
        { departmentId: null, name: 'Sin departamento', count: 1 },
      ]);
      expect(stats.uploadsLast30Days).toHaveLength(30);
      expect(stats.uploadsLast30Days.at(-1)?.count).toBe(2);
    });
  });
});

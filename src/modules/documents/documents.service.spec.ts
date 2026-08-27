import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockPrismaService, type MockPrismaService } from '../../testing/prisma-mock.util.js';
import { buildDocument } from '../../testing/fixtures.js';
import { DocumentsService } from './documents.service.js';
import type { FileStorage } from './storage/file-storage.js';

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
    service = new DocumentsService(prisma, fileStorage as unknown as FileStorage);
  });

  describe('create', () => {
    it('rejects a request with no file', async () => {
      await expect(service.create(undefined, { title: 'X' }, 'user-1')).rejects.toBeInstanceOf(BadRequestException);
      expect(fileStorage.save).not.toHaveBeenCalled();
    });

    it('rejects a disallowed mime type before touching storage', async () => {
      await expect(
        service.create(fakeFile({ mimetype: 'application/x-msdownload' }), { title: 'X' }, 'user-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(fileStorage.save).not.toHaveBeenCalled();
    });

    it('saves the file then creates the row', async () => {
      fileStorage.save.mockResolvedValue({ storageKey: 'abc.pdf', size: 13 });
      prisma.document.create.mockResolvedValue(buildDocument({ storageKey: 'abc.pdf' }));

      await service.create(fakeFile(), { title: 'Historia clínica' }, 'user-1');

      expect(fileStorage.save).toHaveBeenCalledWith(expect.any(Buffer), 'historia-clinica.pdf');
      expect(prisma.document.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ title: 'Historia clínica', storageKey: 'abc.pdf', uploadedById: 'user-1' }),
      });
    });

    it('deletes the just-saved file if the database write fails', async () => {
      fileStorage.save.mockResolvedValue({ storageKey: 'abc.pdf', size: 13 });
      prisma.document.create.mockRejectedValue(new Error('db down'));

      await expect(service.create(fakeFile(), { title: 'X' }, 'user-1')).rejects.toThrow();
      expect(fileStorage.delete).toHaveBeenCalledWith('abc.pdf');
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when missing or soft-deleted', async () => {
      prisma.document.findFirst.mockResolvedValue(null);
      await expect(service.findOne('missing')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('remove', () => {
    it('soft-deletes without touching the file on disk', async () => {
      prisma.document.findFirst.mockResolvedValue(buildDocument({ id: '1' }));
      prisma.document.update.mockResolvedValue(buildDocument({ id: '1' }));

      await service.remove('1');

      expect(prisma.document.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: { deletedAt: expect.any(Date) },
      });
      expect(fileStorage.delete).not.toHaveBeenCalled();
    });
  });
});

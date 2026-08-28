import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { createMockPrismaService, type MockPrismaService } from '../../testing/prisma-mock.util.js';
import { buildAuthenticatedUser as buildUser } from '../../testing/fixtures.js';
import { ALL_FOLDERS, SharingService } from './sharing.service.js';

describe('SharingService', () => {
  let service: SharingService;
  let prisma: MockPrismaService;

  beforeEach(() => {
    prisma = createMockPrismaService();
    service = new SharingService(prisma);
  });

  describe('isOwner', () => {
    it('is true for ADMINISTRADOR regardless of department', () => {
      expect(service.isOwner(buildUser({ role: 'ADMINISTRADOR', departmentId: null }), 'dept-b')).toBe(true);
    });

    it('is true when the resource department matches the user department', () => {
      expect(service.isOwner(buildUser({ departmentId: 'dept-a' }), 'dept-a')).toBe(true);
    });

    it('is false for a null resource department (ADMINISTRADOR-only) and for a mismatched department', () => {
      expect(service.isOwner(buildUser({ departmentId: 'dept-a' }), null)).toBe(false);
      expect(service.isOwner(buildUser({ departmentId: 'dept-a' }), 'dept-b')).toBe(false);
    });
  });

  describe('getAccessibleFolderIds', () => {
    it('returns ALL_FOLDERS for ADMINISTRADOR without querying anything', async () => {
      const result = await service.getAccessibleFolderIds(buildUser({ role: 'ADMINISTRADOR' }));
      expect(result).toBe(ALL_FOLDERS);
      expect(prisma.folder.findMany).not.toHaveBeenCalled();
    });

    it('includes the user\'s own department folders, a directly-shared folder, and every descendant of either — nothing else', async () => {
      // Tree:
      //   own (dept-a)
      //     └─ ownChild
      //   shared (dept-b, shared with dept-a)
      //     └─ sharedChild
      //       └─ sharedGrandchild
      //   unrelated (dept-b, not shared)
      prisma.folder.findMany.mockResolvedValue(
        [
          { id: 'own', parentId: null, departmentId: 'dept-a' },
          { id: 'own-child', parentId: 'own', departmentId: null },
          { id: 'shared', parentId: null, departmentId: 'dept-b' },
          { id: 'shared-child', parentId: 'shared', departmentId: null },
          { id: 'shared-grandchild', parentId: 'shared-child', departmentId: null },
          { id: 'unrelated', parentId: null, departmentId: 'dept-b' },
        ] as never,
      );
      prisma.folderShare.findMany.mockResolvedValue([{ folderId: 'shared' }] as never);

      const result = await service.getAccessibleFolderIds(buildUser({ departmentId: 'dept-a' }));

      expect(result).not.toBe(ALL_FOLDERS);
      expect(new Set(result as string[])).toEqual(
        new Set(['own', 'own-child', 'shared', 'shared-child', 'shared-grandchild']),
      );
      expect(result).not.toContain('unrelated');
    });

    it('grants access via a folder shared directly with the user (not their department)', async () => {
      prisma.folder.findMany.mockResolvedValue([{ id: 'someones-folder', parentId: null, departmentId: 'dept-b' }] as never);
      prisma.folderShare.findMany.mockResolvedValue([{ folderId: 'someones-folder' }] as never);

      const result = await service.getAccessibleFolderIds(buildUser({ id: 'user-1', departmentId: 'dept-a' }));

      expect(result).toEqual(['someones-folder']);
    });
  });

  describe('canReadDocument', () => {
    it('is true for the owning department without any query', async () => {
      const result = await service.canReadDocument(buildUser({ departmentId: 'dept-a' }), {
        id: 'doc-1',
        departmentId: 'dept-a',
        folderId: null,
      });
      expect(result).toBe(true);
      expect(prisma.documentShare.findFirst).not.toHaveBeenCalled();
    });

    it('is true when the document is shared directly', async () => {
      prisma.documentShare.findFirst.mockResolvedValue({ id: 'share-1' } as never);

      const result = await service.canReadDocument(buildUser({ departmentId: 'dept-a' }), {
        id: 'doc-1',
        departmentId: 'dept-b',
        folderId: null,
      });

      expect(result).toBe(true);
    });

    it('is false for a different department, no share, and no folder', async () => {
      prisma.documentShare.findFirst.mockResolvedValue(null);

      const result = await service.canReadDocument(buildUser({ departmentId: 'dept-a' }), {
        id: 'doc-1',
        departmentId: 'dept-b',
        folderId: null,
      });

      expect(result).toBe(false);
    });

    it('falls through to the folder-accessibility check when there is no direct match', async () => {
      prisma.documentShare.findFirst.mockResolvedValue(null);
      prisma.folder.findMany.mockResolvedValue([{ id: 'folder-1', parentId: null, departmentId: 'dept-b' }] as never);
      prisma.folderShare.findMany.mockResolvedValue([{ folderId: 'folder-1' }] as never);

      const result = await service.canReadDocument(buildUser({ departmentId: 'dept-a' }), {
        id: 'doc-1',
        departmentId: 'dept-b',
        folderId: 'folder-1',
      });

      expect(result).toBe(true);
    });
  });

  describe('shareDocument', () => {
    it('rejects a request with neither departmentId nor userId', async () => {
      prisma.document.findFirst.mockResolvedValue({ id: 'doc-1', departmentId: 'dept-a', folderId: null } as never);

      await expect(service.shareDocument(buildUser({ departmentId: 'dept-a' }), 'doc-1', {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects a request with both departmentId and userId', async () => {
      prisma.document.findFirst.mockResolvedValue({ id: 'doc-1', departmentId: 'dept-a', folderId: null } as never);

      await expect(
        service.shareDocument(buildUser({ departmentId: 'dept-a' }), 'doc-1', { departmentId: 'dept-b', userId: 'user-2' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a non-owner (404, not 403 — never confirms the document exists)', async () => {
      prisma.document.findFirst.mockResolvedValue({ id: 'doc-1', departmentId: 'dept-b', folderId: null } as never);

      await expect(
        service.shareDocument(buildUser({ departmentId: 'dept-a' }), 'doc-1', { departmentId: 'dept-c' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.documentShare.create).not.toHaveBeenCalled();
    });

    it('creates a share for the owning department', async () => {
      prisma.document.findFirst.mockResolvedValue({ id: 'doc-1', departmentId: 'dept-a', folderId: null } as never);
      prisma.documentShare.create.mockResolvedValue({ id: 'share-1' } as never);

      await service.shareDocument(buildUser({ id: 'admin-1', departmentId: 'dept-a' }), 'doc-1', { departmentId: 'dept-b' });

      expect(prisma.documentShare.create).toHaveBeenCalledWith({
        data: { documentId: 'doc-1', departmentId: 'dept-b', userId: undefined, sharedById: 'admin-1' },
      });
    });
  });
});

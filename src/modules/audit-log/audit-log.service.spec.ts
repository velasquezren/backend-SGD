import { beforeEach, describe, expect, it } from 'vitest';
import { createMockPrismaService, type MockPrismaService } from '../../testing/prisma-mock.util.js';
import { buildAuditLog } from '../../testing/fixtures.js';
import { AuditLogService } from './audit-log.service.js';

describe('AuditLogService', () => {
  let service: AuditLogService;
  let prisma: MockPrismaService;

  beforeEach(() => {
    prisma = createMockPrismaService();
    service = new AuditLogService(prisma);
  });

  describe('record', () => {
    it('writes a row with the given fields', async () => {
      prisma.auditLog.create.mockResolvedValue(buildAuditLog());

      await service.record({
        actorId: 'user-1',
        actorEmail: 'admin@montalvo.local',
        action: 'documents:create',
        resourceType: 'document',
        resourceId: 'doc-1',
        metadata: { method: 'POST', path: '/api/documents' },
      });

      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: {
          actorId: 'user-1',
          actorEmail: 'admin@montalvo.local',
          action: 'documents:create',
          resourceType: 'document',
          resourceId: 'doc-1',
          metadata: { method: 'POST', path: '/api/documents' },
        },
      });
    });

    it('swallows a write failure instead of throwing — recording must never fail the action it observed', async () => {
      prisma.auditLog.create.mockRejectedValue(new Error('db down'));

      await expect(
        service.record({ actorId: null, actorEmail: 'unknown', action: 'auth:login', resourceType: 'auth', resourceId: null }),
      ).resolves.toBeUndefined();
    });
  });

  describe('findAll', () => {
    it('filters by resourceType, action, actorId, and a createdAt range', async () => {
      prisma.auditLog.findMany.mockResolvedValue([buildAuditLog()]);
      prisma.auditLog.count.mockResolvedValue(1);

      await service.findAll({
        page: 1,
        pageSize: 20,
        skip: 0,
        take: 20,
        resourceType: 'document',
        action: 'documents:delete',
        actorId: 'user-1',
        from: '2026-01-01',
        to: '2026-01-31',
      } as never);

      expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
        where: {
          resourceType: 'document',
          action: 'documents:delete',
          actorId: 'user-1',
          createdAt: { gte: new Date('2026-01-01'), lte: new Date('2026-01-31') },
        },
        skip: 0,
        take: 20,
        orderBy: { createdAt: 'desc' },
      });
    });
  });
});

import { Injectable, Logger } from '@nestjs/common';
import type { AuditLog, Prisma } from '@prisma/client';
import { PaginatedResponseDto } from '../../common/dto/paginated-response.dto.js';
import { PrismaService } from '../../database/prisma/prisma.service.js';
import type { ListAuditLogQueryDto } from './dto/list-audit-log-query.dto.js';

export interface RecordAuditLogInput {
  actorId: string | null;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Deliberately deviates from the standard module skeleton
 * (docs/ARCHITECTURE.md §7): there is no `create`/`update` DTO or endpoint
 * — `record()` is called only by `AuditLogInterceptor`, never directly by a
 * controller, so the write path has no user-facing validation surface.
 */
@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Never throws — a failure to *record* an action must never fail the
   * action itself. `AuditLogInterceptor` also wraps its call in a
   * `.catch()` as a second line of defense; this one is for any other
   * caller that forgets to.
   */
  async record(input: RecordAuditLogInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: input.actorId,
          actorEmail: input.actorEmail,
          action: input.action,
          resourceType: input.resourceType,
          resourceId: input.resourceId,
          metadata: (input.metadata as Prisma.InputJsonValue) ?? undefined,
        },
      });
    } catch (error) {
      this.logger.error(`Failed to record audit log entry for "${input.action}"`, error);
    }
  }

  async findAll(query: ListAuditLogQueryDto): Promise<PaginatedResponseDto<AuditLog>> {
    const where: Prisma.AuditLogWhereInput = {
      ...(query.resourceType ? { resourceType: query.resourceType } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({ where, skip: query.skip, take: query.take, orderBy: { createdAt: 'desc' } }),
      this.prisma.auditLog.count({ where }),
    ]);

    return new PaginatedResponseDto(items, total, query.page, query.pageSize);
  }
}

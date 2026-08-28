import { Controller, Get, Query } from '@nestjs/common';
import { PERMISSIONS } from '../../common/constants/permissions.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { AuditLogService } from './audit-log.service.js';
import { ListAuditLogQueryDto } from './dto/list-audit-log-query.dto.js';

/** Read-only — see `AuditLogService`'s doc-comment for why there's no create/update/delete route here. */
@Controller('audit-log')
export class AuditLogController {
  constructor(private readonly auditLogService: AuditLogService) {}

  @RequirePermissions(PERMISSIONS.audit.read)
  @Get()
  findAll(@Query() query: ListAuditLogQueryDto) {
    return this.auditLogService.findAll(query);
  }
}

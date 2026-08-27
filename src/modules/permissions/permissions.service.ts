import { Injectable } from '@nestjs/common';
import type { Permission } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service.js';

/**
 * Read-only on purpose: the permission catalog is seed-only (see
 * `prisma/seed.ts` and docs/RBAC.md). There is no create/update/delete here
 * — a permission string the `PermissionsGuard` can check has to exist
 * *before* any role can be granted it, so it cannot come from a runtime API
 * call.
 */
@Injectable()
export class PermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(): Promise<Permission[]> {
    return this.prisma.permission.findMany({ orderBy: [{ resource: 'asc' }, { action: 'asc' }] });
  }
}

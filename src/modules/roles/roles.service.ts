import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, Role } from '@prisma/client';
import { PaginatedResponseDto } from '../../common/dto/paginated-response.dto.js';
import type { PermissionKey } from '../../common/constants/permissions.js';
import { rethrowPrismaWriteError } from '../../common/errors/prisma-error.util.js';
import { PrismaService } from '../../database/prisma/prisma.service.js';
import type { AssignPermissionsDto } from './dto/assign-permissions.dto.js';
import type { CreateRoleDto } from './dto/create-role.dto.js';
import type { ListRolesQueryDto } from './dto/list-roles-query.dto.js';
import type { UpdateRoleDto } from './dto/update-role.dto.js';

export interface RoleWithPermissions extends Role {
  permissions: PermissionKey[];
}

const roleWithPermissionsInclude = { permissions: { include: { permission: true } } } as const;

@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateRoleDto): Promise<Role> {
    try {
      return await this.prisma.role.create({ data: dto });
    } catch (error) {
      rethrowPrismaWriteError(error, { unique: `Role name "${dto.name}" is already in use` });
    }
  }

  async findAll(query: ListRolesQueryDto): Promise<PaginatedResponseDto<Role>> {
    const where: Prisma.RoleWhereInput = query.search
      ? { name: { contains: query.search, mode: 'insensitive' } }
      : {};

    const [items, total] = await Promise.all([
      this.prisma.role.findMany({ where, skip: query.skip, take: query.take, orderBy: { name: 'asc' } }),
      this.prisma.role.count({ where }),
    ]);

    return new PaginatedResponseDto(items, total, query.page, query.pageSize);
  }

  async findOne(id: string): Promise<RoleWithPermissions> {
    const role = await this.prisma.role.findUnique({ where: { id }, include: roleWithPermissionsInclude });
    if (!role) {
      throw new NotFoundException(`Role "${id}" not found`);
    }
    return this.toRoleWithPermissions(role);
  }

  async update(id: string, dto: UpdateRoleDto): Promise<Role> {
    const role = await this.assertExists(id);
    if (role.isSystem && dto.name && dto.name !== role.name) {
      throw new ForbiddenException('System roles cannot be renamed');
    }
    try {
      return await this.prisma.role.update({ where: { id }, data: dto });
    } catch (error) {
      rethrowPrismaWriteError(error, { unique: `Role name "${dto.name}" is already in use` });
    }
  }

  /** Hard delete: roles are configuration, not user-generated content — no soft-delete needed. */
  async remove(id: string): Promise<void> {
    const role = await this.assertExists(id);
    if (role.isSystem) {
      throw new ForbiddenException('System roles cannot be deleted');
    }
    // Cascades: RolePermission and UserRole rows for this role are removed
    // too (see prisma/schema.prisma), so every user holding it loses it
    // immediately.
    await this.prisma.role.delete({ where: { id } });
  }

  /** Replaces the role's full permission set. System roles are permission-locked: edit `prisma/seed.ts` instead. */
  async setPermissions(id: string, dto: AssignPermissionsDto): Promise<RoleWithPermissions> {
    const role = await this.assertExists(id);
    if (role.isSystem) {
      throw new ForbiddenException('System roles are permission-locked; change prisma/seed.ts instead');
    }

    const permissions = await this.prisma.permission.findMany({ where: { key: { in: dto.permissions } } });
    if (permissions.length !== dto.permissions.length) {
      throw new BadRequestException('One or more permissions do not exist in the catalog');
    }

    await this.prisma.$transaction([
      this.prisma.rolePermission.deleteMany({ where: { roleId: id } }),
      this.prisma.rolePermission.createMany({
        data: permissions.map((permission) => ({ roleId: id, permissionId: permission.id })),
      }),
    ]);

    return this.findOne(id);
  }

  private async assertExists(id: string): Promise<Role> {
    const role = await this.prisma.role.findUnique({ where: { id } });
    if (!role) {
      throw new NotFoundException(`Role "${id}" not found`);
    }
    return role;
  }

  private toRoleWithPermissions(
    role: Role & { permissions: { permission: { key: string } }[] },
  ): RoleWithPermissions {
    const { permissions, ...rest } = role;
    return { ...rest, permissions: permissions.map((p) => p.permission.key) as PermissionKey[] };
  }
}

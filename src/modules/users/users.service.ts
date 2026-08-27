import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, User } from '@prisma/client';
import { PaginatedResponseDto } from '../../common/dto/paginated-response.dto.js';
import { rethrowPrismaWriteError } from '../../common/errors/prisma-error.util.js';
import { hashPassword } from '../../common/utils/password.util.js';
import { PrismaService } from '../../database/prisma/prisma.service.js';
import type { AssignRolesDto } from './dto/assign-roles.dto.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { ListUsersQueryDto } from './dto/list-users-query.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';

export type SafeUser = Omit<User, 'passwordHash'> & { roles: string[] };

const safeUserInclude = { roles: { include: { role: true } } } as const;

/** Everything `AuthService` needs to verify a login and build a JWT payload. */
export type UserForAuth = User & {
  roles: { role: { name: string; permissions: { permission: { key: string } }[] } }[];
};

const userForAuthInclude = {
  roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
} as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateUserDto): Promise<SafeUser> {
    const passwordHash = await hashPassword(dto.password);

    if (dto.roleIds?.length) {
      await this.assertRoleIdsExist(dto.roleIds);
    }

    try {
      const user = await this.prisma.user.create({
        data: {
          email: dto.email,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          departmentId: dto.departmentId,
          roles: dto.roleIds?.length ? { create: dto.roleIds.map((roleId) => ({ roleId })) } : undefined,
        },
        include: safeUserInclude,
      });
      return this.toSafeUser(user);
    } catch (error) {
      rethrowPrismaWriteError(error, {
        unique: `Email "${dto.email}" is already in use`,
        foreignKey: 'departmentId does not reference an existing department',
      });
    }
  }

  async findAll(query: ListUsersQueryDto): Promise<PaginatedResponseDto<SafeUser>> {
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(query.departmentId ? { departmentId: query.departmentId } : {}),
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.search
        ? {
            OR: [
              { email: { contains: query.search, mode: 'insensitive' } },
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { lastName: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip: query.skip,
        take: query.take,
        orderBy: { lastName: 'asc' },
        include: safeUserInclude,
      }),
      this.prisma.user.count({ where }),
    ]);

    return new PaginatedResponseDto(rows.map((u) => this.toSafeUser(u)), total, query.page, query.pageSize);
  }

  async findOne(id: string): Promise<SafeUser> {
    const user = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, include: safeUserInclude });
    if (!user) {
      throw new NotFoundException(`User "${id}" not found`);
    }
    return this.toSafeUser(user);
  }

  /** Used only by `AuthService` — includes the password hash and the full role/permission graph. Never expose this over HTTP. */
  async findActiveByEmailForAuth(email: string): Promise<UserForAuth | null> {
    return this.prisma.user.findFirst({
      where: { email, deletedAt: null, isActive: true },
      include: userForAuthInclude,
    });
  }

  /** Same as above, keyed by id — used when rotating a refresh token to pick up any role/permission change since login. */
  async findActiveByIdForAuth(id: string): Promise<UserForAuth | null> {
    return this.prisma.user.findFirst({
      where: { id, deletedAt: null, isActive: true },
      include: userForAuthInclude,
    });
  }

  async update(id: string, dto: UpdateUserDto): Promise<SafeUser> {
    await this.assertExists(id);
    try {
      const user = await this.prisma.user.update({
        where: { id },
        data: {
          email: dto.email,
          firstName: dto.firstName,
          lastName: dto.lastName,
          departmentId: dto.departmentId,
          isActive: dto.isActive,
        },
        include: safeUserInclude,
      });
      if (dto.isActive === false) {
        await this.revokeAllRefreshTokens(id);
      }
      return this.toSafeUser(user);
    } catch (error) {
      rethrowPrismaWriteError(error, {
        unique: `Email "${dto.email}" is already in use`,
        foreignKey: 'departmentId does not reference an existing department',
      });
    }
  }

  /** Soft delete + revoke every outstanding refresh token, so the account cannot silently keep a session alive. */
  async remove(id: string): Promise<void> {
    await this.assertExists(id);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } }),
      this.prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
  }

  async setRoles(id: string, dto: AssignRolesDto): Promise<SafeUser> {
    await this.assertExists(id);
    if (dto.roleIds.length) {
      await this.assertRoleIdsExist(dto.roleIds);
    }

    await this.prisma.$transaction([
      this.prisma.userRole.deleteMany({ where: { userId: id } }),
      this.prisma.userRole.createMany({ data: dto.roleIds.map((roleId) => ({ userId: id, roleId })) }),
    ]);

    return this.findOne(id);
  }

  private async assertExists(id: string): Promise<void> {
    const exists = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!exists) {
      throw new NotFoundException(`User "${id}" not found`);
    }
  }

  private async assertRoleIdsExist(roleIds: string[]): Promise<void> {
    const found = await this.prisma.role.count({ where: { id: { in: roleIds } } });
    if (found !== roleIds.length) {
      throw new BadRequestException('One or more roleIds do not exist');
    }
  }

  private async revokeAllRefreshTokens(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  private toSafeUser(user: User & { roles: { role: { name: string } }[] }): SafeUser {
    const { passwordHash: _passwordHash, roles, ...rest } = user;
    return { ...rest, roles: roles.map((r) => r.role.name) };
  }
}

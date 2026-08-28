import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, Role, User } from '@prisma/client';
import { PaginatedResponseDto } from '../../common/dto/paginated-response.dto.js';
import { rethrowPrismaWriteError } from '../../common/errors/prisma-error.util.js';
import { hashPassword } from '../../common/utils/password.util.js';
import { PrismaService } from '../../database/prisma/prisma.service.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { ListUsersQueryDto } from './dto/list-users-query.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';

export type SafeUser = Omit<User, 'passwordHash'>;

/** Everything `AuthService` needs to verify a login and build a JWT payload — `role` is a plain column, no relation to include. */
export type UserForAuth = User;

export interface UserStats {
  total: number;
  byRole: Record<Role, number>;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateUserDto): Promise<SafeUser> {
    const passwordHash = await hashPassword(dto.password);

    try {
      const user = await this.prisma.user.create({
        data: {
          email: dto.email,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          departmentId: dto.departmentId,
          role: dto.role,
        },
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
      this.prisma.user.findMany({ where, skip: query.skip, take: query.take, orderBy: { lastName: 'asc' } }),
      this.prisma.user.count({ where }),
    ]);

    return new PaginatedResponseDto(rows.map((u) => this.toSafeUser(u)), total, query.page, query.pageSize);
  }

  async findOne(id: string): Promise<SafeUser> {
    const user = await this.prisma.user.findFirst({ where: { id, deletedAt: null } });
    if (!user) {
      throw new NotFoundException(`User "${id}" not found`);
    }
    return this.toSafeUser(user);
  }

  /** Used only by `AuthService` — includes the password hash. Never expose this over HTTP. */
  async findActiveByEmailForAuth(email: string): Promise<UserForAuth | null> {
    return this.prisma.user.findFirst({ where: { email, deletedAt: null, isActive: true } });
  }

  /** Same as above, keyed by id — used when rotating a refresh token to pick up any role change since login. */
  async findActiveByIdForAuth(id: string): Promise<UserForAuth | null> {
    return this.prisma.user.findFirst({ where: { id, deletedAt: null, isActive: true } });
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
          role: dto.role,
          isActive: dto.isActive,
        },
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

  /** Admin-only (same guard as the rest of this controller) — powers the dashboard's users-by-role chart. */
  async getStats(): Promise<UserStats> {
    const [total, byRoleRaw] = await Promise.all([
      this.prisma.user.count({ where: { deletedAt: null } }),
      this.prisma.user.groupBy({ by: ['role'], where: { deletedAt: null }, _count: { _all: true } }),
    ]);

    const byRole = { SOLICITANTE: 0, REVISOR: 0, ADMINISTRADOR: 0 } as Record<Role, number>;
    for (const row of byRoleRaw) {
      byRole[row.role] = row._count._all;
    }

    return { total, byRole };
  }

  private async assertExists(id: string): Promise<void> {
    const exists = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!exists) {
      throw new NotFoundException(`User "${id}" not found`);
    }
  }

  private async revokeAllRefreshTokens(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  private toSafeUser(user: User): SafeUser {
    const { passwordHash: _passwordHash, ...rest } = user;
    return rest;
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import type { Department, Prisma } from '@prisma/client';
import { PaginatedResponseDto } from '../../common/dto/paginated-response.dto.js';
import { rethrowPrismaWriteError } from '../../common/errors/prisma-error.util.js';
import { PrismaService } from '../../database/prisma/prisma.service.js';
import type { CreateDepartmentDto } from './dto/create-department.dto.js';
import type { ListDepartmentsQueryDto } from './dto/list-departments-query.dto.js';
import type { UpdateDepartmentDto } from './dto/update-department.dto.js';

@Injectable()
export class DepartmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateDepartmentDto): Promise<Department> {
    try {
      return await this.prisma.department.create({ data: dto });
    } catch (error) {
      rethrowPrismaWriteError(error, {
        unique: `Department code "${dto.code}" is already in use`,
        foreignKey: 'parentId does not reference an existing department',
      });
    }
  }

  async findAll(query: ListDepartmentsQueryDto): Promise<PaginatedResponseDto<Department>> {
    const where: Prisma.DepartmentWhereInput = {
      deletedAt: null,
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.department.findMany({ where, skip: query.skip, take: query.take, orderBy: { name: 'asc' } }),
      this.prisma.department.count({ where }),
    ]);

    return new PaginatedResponseDto(items, total, query.page, query.pageSize);
  }

  async findOne(id: string): Promise<Department> {
    const department = await this.prisma.department.findFirst({ where: { id, deletedAt: null } });
    if (!department) {
      throw new NotFoundException(`Department "${id}" not found`);
    }
    return department;
  }

  async update(id: string, dto: UpdateDepartmentDto): Promise<Department> {
    await this.findOne(id);
    try {
      return await this.prisma.department.update({ where: { id }, data: dto });
    } catch (error) {
      rethrowPrismaWriteError(error, {
        unique: `Department code "${dto.code}" is already in use`,
        foreignKey: 'parentId does not reference an existing department',
      });
    }
  }

  /** Soft delete: keeps the row (and its document/user history) but hides it from normal reads. */
  async remove(id: string): Promise<void> {
    await this.findOne(id);
    await this.prisma.department.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
  }
}

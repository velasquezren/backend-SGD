import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Folder, Prisma } from '@prisma/client';
import { rethrowPrismaWriteError } from '../../common/errors/prisma-error.util.js';
import { PrismaService } from '../../database/prisma/prisma.service.js';
import type { CreateFolderDto } from './dto/create-folder.dto.js';
import type { ListFoldersQueryDto } from './dto/list-folders-query.dto.js';
import type { UpdateFolderDto } from './dto/update-folder.dto.js';

@Injectable()
export class FoldersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateFolderDto): Promise<Folder> {
    if (dto.parentId) {
      await this.findOne(dto.parentId);
    }
    try {
      return await this.prisma.folder.create({ data: dto });
    } catch (error) {
      rethrowPrismaWriteError(error, {
        foreignKey: 'parentId or departmentId does not reference an existing record',
      });
    }
  }

  /** Every folder, unpaginated — the frontend walks `parentId` client-side to build the tree. See `ListFoldersQueryDto`'s doc-comment. */
  async findAll(query: ListFoldersQueryDto): Promise<Folder[]> {
    const where: Prisma.FolderWhereInput = {
      deletedAt: null,
      ...(query.departmentId ? { departmentId: query.departmentId } : {}),
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
    };

    return this.prisma.folder.findMany({ where, orderBy: { name: 'asc' } });
  }

  async findOne(id: string): Promise<Folder> {
    const folder = await this.prisma.folder.findFirst({ where: { id, deletedAt: null } });
    if (!folder) {
      throw new NotFoundException(`Folder "${id}" not found`);
    }
    return folder;
  }

  async update(id: string, dto: UpdateFolderDto): Promise<Folder> {
    await this.findOne(id);
    if (dto.parentId) {
      if (dto.parentId === id) {
        throw new BadRequestException('A folder cannot be its own parent');
      }
      await this.assertNotDescendant(id, dto.parentId);
    }
    try {
      return await this.prisma.folder.update({ where: { id }, data: dto });
    } catch (error) {
      rethrowPrismaWriteError(error, {
        foreignKey: 'parentId or departmentId does not reference an existing record',
      });
    }
  }

  /** Soft delete: `onDelete: Cascade` on `parentId` only applies to hard deletes, so children are re-parented explicitly first to avoid orphaning them under a hidden folder. */
  async remove(id: string): Promise<void> {
    const folder = await this.findOne(id);
    await this.prisma.$transaction([
      this.prisma.folder.updateMany({ where: { parentId: id }, data: { parentId: folder.parentId } }),
      this.prisma.folder.update({ where: { id }, data: { deletedAt: new Date() } }),
    ]);
  }

  /** Prevents a folder from being moved underneath its own descendant (which would disconnect it from the tree root). */
  private async assertNotDescendant(id: string, candidateParentId: string): Promise<void> {
    let current: Folder | null = await this.findOne(candidateParentId);
    while (current) {
      if (current.id === id) {
        throw new BadRequestException('Cannot move a folder into its own descendant');
      }
      if (!current.parentId) break;
      current = await this.prisma.folder.findFirst({ where: { id: current.parentId, deletedAt: null } });
    }
  }
}

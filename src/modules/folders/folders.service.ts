import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Folder, Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.interface.js';
import { rethrowPrismaWriteError } from '../../common/errors/prisma-error.util.js';
import { PrismaService } from '../../database/prisma/prisma.service.js';
import { ALL_FOLDERS, SharingService } from '../sharing/sharing.service.js';
import type { CreateFolderDto } from './dto/create-folder.dto.js';
import type { ListFoldersQueryDto } from './dto/list-folders-query.dto.js';
import type { UpdateFolderDto } from './dto/update-folder.dto.js';

@Injectable()
export class FoldersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sharingService: SharingService,
  ) {}

  async create(dto: CreateFolderDto, user: AuthenticatedUser): Promise<Folder> {
    if (dto.parentId) {
      const parent = await this.findOne(dto.parentId, user);
      // Read access to the parent (e.g. via a share) isn't enough to
      // create inside it — sharing is read-only by design, see
      // docs/adr/0006-department-scoped-visibility.md.
      if (!this.sharingService.isOwner(user, parent.departmentId)) {
        throw new NotFoundException(`Folder "${dto.parentId}" not found`);
      }
    }
    try {
      return await this.prisma.folder.create({ data: dto });
    } catch (error) {
      rethrowPrismaWriteError(error, {
        foreignKey: 'parentId or departmentId does not reference an existing record',
      });
    }
  }

  /**
   * Every folder *the user can see*, unpaginated — the frontend walks
   * `parentId` client-side to build the tree. See `ListFoldersQueryDto`'s
   * doc-comment for the unpaginated part; the visibility scoping itself is
   * new as of docs/adr/0006-department-scoped-visibility.md.
   */
  async findAll(query: ListFoldersQueryDto, user: AuthenticatedUser): Promise<Folder[]> {
    const accessibleFolders = user.role === 'ADMINISTRADOR' ? ALL_FOLDERS : await this.sharingService.getAccessibleFolderIds(user);
    const where: Prisma.FolderWhereInput = {
      deletedAt: null,
      ...(accessibleFolders === ALL_FOLDERS ? {} : { id: { in: accessibleFolders } }),
      ...(query.departmentId ? { departmentId: query.departmentId } : {}),
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
    };

    return this.prisma.folder.findMany({ where, orderBy: { name: 'asc' } });
  }

  async findOne(id: string, user: AuthenticatedUser): Promise<Folder> {
    const folder = await this.prisma.folder.findFirst({ where: { id, deletedAt: null } });
    // Same message either way — see `DocumentsService.findOne`'s doc-comment.
    if (!folder || !(await this.sharingService.canReadFolder(user, folder))) {
      throw new NotFoundException(`Folder "${id}" not found`);
    }
    return folder;
  }

  async update(id: string, dto: UpdateFolderDto, user: AuthenticatedUser): Promise<Folder> {
    const existing = await this.findOne(id, user);
    if (!this.sharingService.isOwner(user, existing.departmentId)) {
      throw new NotFoundException(`Folder "${id}" not found`);
    }
    if (dto.parentId) {
      if (dto.parentId === id) {
        throw new BadRequestException('A folder cannot be its own parent');
      }
      await this.assertNotDescendant(id, dto.parentId);
      if (dto.parentId !== existing.parentId) {
        await this.sharingService.assertCanWriteToFolder(user, dto.parentId);
      }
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
  async remove(id: string, user: AuthenticatedUser): Promise<void> {
    const folder = await this.findOne(id, user);
    if (!this.sharingService.isOwner(user, folder.departmentId)) {
      throw new NotFoundException(`Folder "${id}" not found`);
    }
    await this.prisma.$transaction([
      this.prisma.folder.updateMany({ where: { parentId: id }, data: { parentId: folder.parentId } }),
      this.prisma.folder.update({ where: { id }, data: { deletedAt: new Date() } }),
    ]);
  }

  /**
   * Prevents a folder from being moved underneath its own descendant
   * (which would disconnect it from the tree root). A structural check on
   * the tree itself, not a visibility one — queries Prisma directly
   * rather than going through `findOne`'s access-controlled read (the
   * actual "may this user write here" check already happened via
   * `assertCanWriteToFolder` on the direct target before this runs).
   */
  private async assertNotDescendant(id: string, candidateParentId: string): Promise<void> {
    let current: Folder | null = await this.prisma.folder.findFirst({ where: { id: candidateParentId, deletedAt: null } });
    while (current) {
      if (current.id === id) {
        throw new BadRequestException('Cannot move a folder into its own descendant');
      }
      if (!current.parentId) break;
      current = await this.prisma.folder.findFirst({ where: { id: current.parentId, deletedAt: null } });
    }
  }
}

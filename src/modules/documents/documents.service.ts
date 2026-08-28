import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Document, Prisma } from '@prisma/client';
import { PaginatedResponseDto } from '../../common/dto/paginated-response.dto.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.interface.js';
import { bucketByDay, type DailyBucket } from '../../common/utils/date-bucket.util.js';
import { rethrowPrismaWriteError } from '../../common/errors/prisma-error.util.js';
import { PrismaService } from '../../database/prisma/prisma.service.js';
import { ALL_FOLDERS, SharingService } from '../sharing/sharing.service.js';
import { FILE_STORAGE, type FileStorage } from './storage/file-storage.js';
import type { CreateDocumentDto } from './dto/create-document.dto.js';
import type { ListDocumentsQueryDto } from './dto/list-documents-query.dto.js';
import type { UpdateDocumentDto } from './dto/update-document.dto.js';

const STATS_TREND_DAYS = 30;

export interface DocumentStats {
  total: number;
  byDepartment: { departmentId: string | null; name: string; count: number }[];
  uploadsLast30Days: DailyBucket[];
}

/**
 * Allowlist, not a denylist — a clinic document system has no business
 * accepting arbitrary executables. Extend this list deliberately, not by
 * removing the check.
 */
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
]);

export const MAX_DOCUMENT_SIZE_BYTES = 20 * 1024 * 1024; // 20MB

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(FILE_STORAGE) private readonly fileStorage: FileStorage,
    private readonly sharingService: SharingService,
  ) {}

  async create(file: Express.Multer.File | undefined, dto: CreateDocumentDto, uploader: AuthenticatedUser): Promise<Document> {
    if (!file) {
      throw new BadRequestException('A file is required');
    }
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException(`File type "${file.mimetype}" is not allowed`);
    }
    if (dto.folderId) {
      // Fail before touching storage — read access to a folder (e.g. via
      // a share) isn't enough to upload into it.
      await this.sharingService.assertCanWriteToFolder(uploader, dto.folderId);
    }

    const saved = await this.fileStorage.save(file.buffer, file.originalname);
    try {
      return await this.prisma.document.create({
        data: {
          title: dto.title,
          description: dto.description,
          // Required by `CreateDocumentDto` as of ADR 0006 — a document
          // with no owning department is ADMINISTRADOR-only to read, never
          // the intent of a normal upload. `uploader` kept as a parameter
          // (not just `uploadedById: string` as before) so this service
          // has the full actor for the visibility checks below.
          departmentId: dto.departmentId,
          folderId: dto.folderId,
          fileName: file.originalname,
          mimeType: file.mimetype,
          fileSize: saved.size,
          storageKey: saved.storageKey,
          uploadedById: uploader.id,
        },
      });
    } catch (error) {
      // Don't orphan the file on disk if the DB write fails.
      await this.fileStorage.delete(saved.storageKey);
      rethrowPrismaWriteError(error, {
        foreignKey: 'departmentId or folderId does not reference an existing record',
      });
    }
  }

  async findAll(query: ListDocumentsQueryDto, user: AuthenticatedUser): Promise<PaginatedResponseDto<Document>> {
    const where: Prisma.DocumentWhereInput = {
      deletedAt: null,
      ...(await this.visibilityFilter(user)),
      ...(query.departmentId ? { departmentId: query.departmentId } : {}),
      ...(query.folderId ? { folderId: query.folderId } : {}),
      ...(query.search ? { title: { contains: query.search, mode: 'insensitive' } } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.document.findMany({ where, skip: query.skip, take: query.take, orderBy: { createdAt: 'desc' } }),
      this.prisma.document.count({ where }),
    ]);

    return new PaginatedResponseDto(items, total, query.page, query.pageSize);
  }

  /**
   * `undefined` when the caller (ADMINISTRADOR) sees everything — merged
   * into a `where` as `...(undefined)`, a no-op spread, exactly like every
   * other optional filter in this file's `findAll`.
   */
  private async visibilityFilter(user: AuthenticatedUser): Promise<Prisma.DocumentWhereInput | undefined> {
    if (user.role === 'ADMINISTRADOR') return undefined;

    const [accessibleFolders, directSharedIds] = await Promise.all([
      this.sharingService.getAccessibleFolderIds(user),
      this.sharingService.getDirectlySharedDocumentIds(user),
    ]);

    return {
      OR: [
        { departmentId: user.departmentId ?? undefined },
        { folderId: accessibleFolders === ALL_FOLDERS ? undefined : { in: accessibleFolders } },
        { id: { in: directSharedIds } },
      ],
    };
  }

  async findOne(id: string, user: AuthenticatedUser): Promise<Document> {
    const document = await this.prisma.document.findFirst({ where: { id, deletedAt: null } });
    // Same message either way — a document a user can't see reads exactly
    // like one that doesn't exist, so its existence is never confirmed to
    // someone who shouldn't know about it (see docs/adr/0006-*.md).
    if (!document || !(await this.sharingService.canReadDocument(user, document))) {
      throw new NotFoundException(`Document "${id}" not found`);
    }
    return document;
  }

  async update(id: string, dto: UpdateDocumentDto, user: AuthenticatedUser): Promise<Document> {
    const existing = await this.findOne(id, user);
    // A share is read-only by design — only the owning department (or
    // ADMINISTRADOR) may edit, regardless of the `documents:update`
    // permission the caller's role otherwise grants.
    if (!this.sharingService.isOwner(user, existing.departmentId)) {
      throw new NotFoundException(`Document "${id}" not found`);
    }
    if (dto.folderId && dto.folderId !== existing.folderId) {
      await this.sharingService.assertCanWriteToFolder(user, dto.folderId);
    }
    try {
      return await this.prisma.document.update({ where: { id }, data: dto });
    } catch (error) {
      rethrowPrismaWriteError(error, {
        foreignKey: 'departmentId or folderId does not reference an existing record',
      });
    }
  }

  /** Soft delete only — the physical file stays on disk. Reclaiming that space is a deliberately separate future concern (a cleanup job), not tangled into the request path. */
  async remove(id: string, user: AuthenticatedUser): Promise<void> {
    const existing = await this.findOne(id, user);
    if (!this.sharingService.isOwner(user, existing.departmentId)) {
      throw new NotFoundException(`Document "${id}" not found`);
    }
    await this.prisma.document.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  async getFileForDownload(id: string, user: AuthenticatedUser): Promise<{ document: Document; buffer: Buffer }> {
    const document = await this.findOne(id, user);
    const buffer = await this.fileStorage.read(document.storageKey);
    return { document, buffer };
  }

  /** Powers the dashboard's metrics section. Scoped to what `user` can actually see — otherwise the department breakdown would leak other departments' document volume even though the documents themselves stay hidden. */
  async getStats(user: AuthenticatedUser): Promise<DocumentStats> {
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - (STATS_TREND_DAYS - 1));
    const visibility = await this.visibilityFilter(user);
    const where: Prisma.DocumentWhereInput = { deletedAt: null, ...visibility };

    const [total, byDepartmentRaw, departments, recent] = await Promise.all([
      this.prisma.document.count({ where }),
      this.prisma.document.groupBy({ by: ['departmentId'], where, _count: { _all: true } }),
      this.prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true } }),
      this.prisma.document.findMany({
        where: { ...where, createdAt: { gte: since } },
        select: { createdAt: true },
      }),
    ]);

    const departmentNames = new Map(departments.map((d) => [d.id, d.name]));
    const byDepartment = byDepartmentRaw
      .map((row) => ({
        departmentId: row.departmentId,
        name: row.departmentId ? (departmentNames.get(row.departmentId) ?? 'Departamento eliminado') : 'Sin departamento',
        count: row._count._all,
      }))
      .sort((a, b) => b.count - a.count);

    return {
      total,
      byDepartment,
      uploadsLast30Days: bucketByDay(recent.map((r) => r.createdAt), STATS_TREND_DAYS),
    };
  }
}

import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Document, Prisma } from '@prisma/client';
import { PaginatedResponseDto } from '../../common/dto/paginated-response.dto.js';
import { rethrowPrismaWriteError } from '../../common/errors/prisma-error.util.js';
import { PrismaService } from '../../database/prisma/prisma.service.js';
import { FILE_STORAGE, type FileStorage } from './storage/file-storage.js';
import type { CreateDocumentDto } from './dto/create-document.dto.js';
import type { ListDocumentsQueryDto } from './dto/list-documents-query.dto.js';
import type { UpdateDocumentDto } from './dto/update-document.dto.js';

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
  ) {}

  async create(file: Express.Multer.File | undefined, dto: CreateDocumentDto, uploadedById: string): Promise<Document> {
    if (!file) {
      throw new BadRequestException('A file is required');
    }
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException(`File type "${file.mimetype}" is not allowed`);
    }

    const saved = await this.fileStorage.save(file.buffer, file.originalname);
    try {
      return await this.prisma.document.create({
        data: {
          title: dto.title,
          description: dto.description,
          departmentId: dto.departmentId,
          folderId: dto.folderId,
          fileName: file.originalname,
          mimeType: file.mimetype,
          fileSize: saved.size,
          storageKey: saved.storageKey,
          uploadedById,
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

  async findAll(query: ListDocumentsQueryDto): Promise<PaginatedResponseDto<Document>> {
    const where: Prisma.DocumentWhereInput = {
      deletedAt: null,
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

  async findOne(id: string): Promise<Document> {
    const document = await this.prisma.document.findFirst({ where: { id, deletedAt: null } });
    if (!document) {
      throw new NotFoundException(`Document "${id}" not found`);
    }
    return document;
  }

  async update(id: string, dto: UpdateDocumentDto): Promise<Document> {
    await this.findOne(id);
    try {
      return await this.prisma.document.update({ where: { id }, data: dto });
    } catch (error) {
      rethrowPrismaWriteError(error, {
        foreignKey: 'departmentId or folderId does not reference an existing record',
      });
    }
  }

  /** Soft delete only — the physical file stays on disk. Reclaiming that space is a deliberately separate future concern (a cleanup job), not tangled into the request path. */
  async remove(id: string): Promise<void> {
    await this.findOne(id);
    await this.prisma.document.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  async getFileForDownload(id: string): Promise<{ document: Document; buffer: Buffer }> {
    const document = await this.findOne(id);
    const buffer = await this.fileStorage.read(document.storageKey);
    return { document, buffer };
  }
}

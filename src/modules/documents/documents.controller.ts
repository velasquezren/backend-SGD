import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { PERMISSIONS } from '../../common/constants/permissions.js';
import { AuditLog } from '../../common/decorators/audit-log.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.interface.js';
import { CreateShareDto } from '../sharing/dto/create-share.dto.js';
import { SharingService } from '../sharing/sharing.service.js';
import { CreateDocumentDto } from './dto/create-document.dto.js';
import { ListDocumentsQueryDto } from './dto/list-documents-query.dto.js';
import { UpdateDocumentDto } from './dto/update-document.dto.js';
import { DocumentsService, MAX_DOCUMENT_SIZE_BYTES } from './documents.service.js';

@Controller('documents')
export class DocumentsController {
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly sharingService: SharingService,
  ) {}

  @AuditLog('document', PERMISSIONS.documents.create)
  @RequirePermissions(PERMISSIONS.documents.create)
  @Post()
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_DOCUMENT_SIZE_BYTES } }),
  )
  create(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: CreateDocumentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.documentsService.create(file, dto, user);
  }

  @RequirePermissions(PERMISSIONS.documents.read)
  @Get()
  findAll(@Query() query: ListDocumentsQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.documentsService.findAll(query, user);
  }

  // Registered before `:id` so "stats" is never captured as a document id
  // (Nest matches routes in declaration order).
  @RequirePermissions(PERMISSIONS.documents.read)
  @Get('stats')
  getStats(@CurrentUser() user: AuthenticatedUser) {
    return this.documentsService.getStats(user);
  }

  @RequirePermissions(PERMISSIONS.documents.read)
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.documentsService.findOne(id, user);
  }

  // @Res() without `passthrough: true`: this handler owns the response
  // directly, so the global ResponseInterceptor's `{ data, timestamp }`
  // envelope does NOT apply here — the body is the raw file, not JSON.
  // Thrown exceptions (e.g. NotFoundException from a missing document)
  // still go through HttpExceptionFilter as normal.
  @RequirePermissions(PERMISSIONS.documents.read)
  @Get(':id/download')
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ): Promise<void> {
    const { document, buffer } = await this.documentsService.getFileForDownload(id, user);
    res.setHeader('Content-Type', document.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(document.fileName)}"`);
    res.send(buffer);
  }

  @AuditLog('document', PERMISSIONS.documents.update)
  @RequirePermissions(PERMISSIONS.documents.update)
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDocumentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.documentsService.update(id, dto, user);
  }

  @AuditLog('document', PERMISSIONS.documents.delete)
  @RequirePermissions(PERMISSIONS.documents.delete)
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    await this.documentsService.remove(id, user);
    return { id };
  }

  // ---- Sharing (see docs/adr/0006-department-scoped-visibility.md) ----
  // Grouped here, not a separate `/shares` controller, so they read next
  // to the resource they act on. All three require `documents:update` —
  // same permission as editing metadata — plus `SharingService`'s own
  // owning-department check (a share recipient can never manage sharing).

  @RequirePermissions(PERMISSIONS.documents.update)
  @Get(':id/shares')
  listShares(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.sharingService.listDocumentShares(user, id);
  }

  @AuditLog('document', 'documents:share')
  @RequirePermissions(PERMISSIONS.documents.update)
  @Post(':id/shares')
  share(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateShareDto, @CurrentUser() user: AuthenticatedUser) {
    return this.sharingService.shareDocument(user, id, dto);
  }

  @AuditLog('document', 'documents:unshare')
  @RequirePermissions(PERMISSIONS.documents.update)
  @Delete(':id/shares/:shareId')
  async unshare(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('shareId', ParseUUIDPipe) shareId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.sharingService.unshareDocument(user, id, shareId);
    return { id: shareId };
  }
}

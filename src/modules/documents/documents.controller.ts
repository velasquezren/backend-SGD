import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { PERMISSIONS } from '../../common/constants/permissions.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.interface.js';
import { CreateDocumentDto } from './dto/create-document.dto.js';
import { ListDocumentsQueryDto } from './dto/list-documents-query.dto.js';
import { UpdateDocumentDto } from './dto/update-document.dto.js';
import { DocumentsService, MAX_DOCUMENT_SIZE_BYTES } from './documents.service.js';

@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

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
    return this.documentsService.create(file, dto, user.id);
  }

  @RequirePermissions(PERMISSIONS.documents.read)
  @Get()
  findAll(@Query() query: ListDocumentsQueryDto) {
    return this.documentsService.findAll(query);
  }

  @RequirePermissions(PERMISSIONS.documents.read)
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.documentsService.findOne(id);
  }

  // @Res() without `passthrough: true`: this handler owns the response
  // directly, so the global ResponseInterceptor's `{ data, timestamp }`
  // envelope does NOT apply here — the body is the raw file, not JSON.
  // Thrown exceptions (e.g. NotFoundException from a missing document)
  // still go through HttpExceptionFilter as normal.
  @RequirePermissions(PERMISSIONS.documents.read)
  @Get(':id/download')
  async download(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    const { document, buffer } = await this.documentsService.getFileForDownload(id);
    res.setHeader('Content-Type', document.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(document.fileName)}"`);
    res.send(buffer);
  }

  @RequirePermissions(PERMISSIONS.documents.update)
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDocumentDto) {
    return this.documentsService.update(id, dto);
  }

  @RequirePermissions(PERMISSIONS.documents.delete)
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.documentsService.remove(id);
    return { id };
  }
}

import { Module } from '@nestjs/common';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';
import { FILE_STORAGE } from './storage/file-storage.js';
import { LocalFileStorageService } from './storage/local-file-storage.service.js';

@Module({
  controllers: [DocumentsController],
  providers: [DocumentsService, { provide: FILE_STORAGE, useClass: LocalFileStorageService }],
  exports: [DocumentsService],
})
export class DocumentsModule {}

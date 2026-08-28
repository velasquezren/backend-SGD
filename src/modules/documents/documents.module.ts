import { Module } from '@nestjs/common';
import { SharingModule } from '../sharing/sharing.module.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';
import { FILE_STORAGE } from './storage/file-storage.js';
import { LocalFileStorageService } from './storage/local-file-storage.service.js';

@Module({
  imports: [SharingModule],
  controllers: [DocumentsController],
  providers: [DocumentsService, { provide: FILE_STORAGE, useClass: LocalFileStorageService }],
  exports: [DocumentsService],
})
export class DocumentsModule {}

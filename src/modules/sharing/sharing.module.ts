import { Module } from '@nestjs/common';
import { SharingService } from './sharing.service.js';

/**
 * No controller here on purpose — the `/documents/:id/shares` and
 * `/folders/:id/shares` routes live on `DocumentsController`/
 * `FoldersController` (each imports this module for `SharingService`),
 * grouped with the resource they act on rather than a separate top-level
 * `/shares` prefix. See `docs/adr/0006-department-scoped-visibility.md`.
 */
@Module({
  providers: [SharingService],
  exports: [SharingService],
})
export class SharingModule {}

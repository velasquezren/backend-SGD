import { PartialType } from '@nestjs/mapped-types';
import { CreateDocumentDto } from './create-document.dto.js';

/** Metadata only — replacing the file itself isn't supported yet (see the `Document` model's doc-comment: no versioning in phase 1). Delete and re-upload instead. */
export class UpdateDocumentDto extends PartialType(CreateDocumentDto) {}

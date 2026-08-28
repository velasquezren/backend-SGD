import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

/** Fields alongside the multipart `file` upload — see `documents.controller.ts`. */
export class CreateDocumentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  /** Owning department — required since ADR 0006: a document with none is ADMINISTRADOR-only until assigned, see docs/adr/0006-department-scoped-visibility.md. */
  @IsUUID()
  departmentId!: string;

  @IsOptional()
  @IsUUID()
  folderId?: string;
}

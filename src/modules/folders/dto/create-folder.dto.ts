import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateFolderDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  /** Nested inside another folder — omit for a top-level folder. */
  @IsOptional()
  @IsUUID()
  parentId?: string;

  /** Purely informational context (e.g. "this is Radiología's folder tree") — carries no access-control meaning, see docs/adr/0005-fixed-roles.md. */
  @IsOptional()
  @IsUUID()
  departmentId?: string;
}

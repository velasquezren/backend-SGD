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

  /** Owning department — required since ADR 0006, and DOES gate access now: see docs/adr/0006-department-scoped-visibility.md (supersedes the old "no access-control meaning" note from ADR 0005). */
  @IsUUID()
  departmentId!: string;
}

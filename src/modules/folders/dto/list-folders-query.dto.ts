import { IsOptional, IsString, IsUUID } from 'class-validator';

/**
 * Deliberately NOT `extends PaginationQueryDto` — unlike `departments`/
 * `documents`, folders are always fetched in full so the frontend can build
 * the tree (breadcrumb + subfolder navigation) client-side. A clinic's
 * folder count is small; revisit if that stops being true.
 */
export class ListFoldersQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsUUID()
  departmentId?: string;
}

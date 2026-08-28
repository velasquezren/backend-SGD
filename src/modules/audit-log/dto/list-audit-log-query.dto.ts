import { IsISO8601, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';

export class ListAuditLogQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  resourceType?: string;

  @IsOptional()
  @IsString()
  action?: string;

  @IsOptional()
  @IsUUID()
  actorId?: string;

  /** Inclusive lower bound on `createdAt`, ISO 8601 (e.g. `2026-08-01`). */
  @IsOptional()
  @IsISO8601()
  from?: string;

  /** Inclusive upper bound on `createdAt`, ISO 8601. */
  @IsOptional()
  @IsISO8601()
  to?: string;
}

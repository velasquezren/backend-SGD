import { IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';

export class ListRolesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  search?: string;
}

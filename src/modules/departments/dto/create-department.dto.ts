import { IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateDepartmentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  /** Short, stable identifier (e.g. "RAD", "ADM"). Never reused after deletion. */
  @IsString()
  @Matches(/^[A-Z0-9_-]+$/, { message: 'code must be uppercase letters, numbers, "-" or "_"' })
  @MaxLength(20)
  code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  /** Optional parent department, for future org-chart hierarchy. */
  @IsOptional()
  @IsUUID()
  parentId?: string;
}

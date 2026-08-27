import { Role } from '@prisma/client';
import { IsEmail, IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateUserDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8, { message: 'password must be at least 8 characters' })
  @MaxLength(200)
  password!: string;

  @IsString()
  @MaxLength(120)
  firstName!: string;

  @IsString()
  @MaxLength(120)
  lastName!: string;

  @IsOptional()
  @IsUUID()
  departmentId?: string;

  /** Defaults to the least-privileged role (`SOLICITANTE`, see the Prisma schema's `@default`) if omitted. */
  @IsOptional()
  @IsEnum(Role)
  role?: Role;
}

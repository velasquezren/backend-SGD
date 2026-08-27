import { OmitType, PartialType } from '@nestjs/mapped-types';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateUserDto } from './create-user.dto.js';

/**
 * Password is deliberately not updatable here — see
 * docs/RBAC.md § "Why isn't password change on the users endpoint" for the
 * planned dedicated `auth/change-password` flow (self-service, requires the
 * current password; out of scope for phase 1).
 */
export class UpdateUserDto extends PartialType(OmitType(CreateUserDto, ['password'] as const)) {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

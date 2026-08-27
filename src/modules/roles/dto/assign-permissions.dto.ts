import { ArrayUnique, IsArray, IsIn } from 'class-validator';
import { ALL_PERMISSIONS, type PermissionKey } from '../../../common/constants/permissions.js';

/** Replaces a role's entire permission set (PUT semantics, not additive). */
export class AssignPermissionsDto {
  @IsArray()
  @ArrayUnique()
  @IsIn(ALL_PERMISSIONS, { each: true })
  permissions!: PermissionKey[];
}

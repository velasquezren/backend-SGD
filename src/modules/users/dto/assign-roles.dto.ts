import { ArrayUnique, IsArray, IsUUID } from 'class-validator';

/** Replaces a user's entire role set (PUT semantics, not additive). */
export class AssignRolesDto {
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  roleIds!: string[];
}

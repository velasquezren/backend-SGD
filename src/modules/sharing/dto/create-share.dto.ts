import { IsOptional, IsUUID } from 'class-validator';

/**
 * Exactly one of `departmentId`/`userId` must be set — checked in
 * `SharingService.shareDocument`/`shareFolder`, not here. Cross-field
 * "exactly one of" rules live in the service in this codebase (see e.g.
 * `DocumentsService.create`'s file-presence check), not bolted onto the
 * DTO with a custom class-validator constraint for a single call site.
 */
export class CreateShareDto {
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @IsOptional()
  @IsUUID()
  userId?: string;
}

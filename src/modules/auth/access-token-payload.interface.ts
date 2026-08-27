import type { Role } from '@prisma/client';
import type { PermissionKey } from '../../common/constants/permissions.js';

/**
 * Shape signed into the access token at login/refresh. `JwtStrategy` trusts
 * this payload as-is (no DB round-trip) once the signature checks out —
 * see `common/types/authenticated-user.interface.ts` for why that's the
 * deliberate tradeoff.
 */
export interface AccessTokenPayload {
  sub: string;
  email: string;
  departmentId: string | null;
  role: Role;
  permissions: PermissionKey[];
}

import type { Role } from '@prisma/client';
import type { PermissionKey } from '../constants/permissions.js';

/**
 * Shape of `request.user`, set by `JwtStrategy.validate()` after a valid
 * access token is presented. Permissions are computed from the fixed
 * `ROLE_PERMISSIONS` map (see `common/constants/role-permissions.ts`) and
 * embedded in the JWT payload at login time (see `AuthService.issueTokens`)
 * precisely so `PermissionsGuard` never has to hit the database — a role
 * change takes effect on next login/refresh, not mid-session. If that
 * staleness window ever becomes a problem, see
 * docs/adr/0005-fixed-roles.md before reaching for a per-request DB lookup.
 */
export interface AuthenticatedUser {
  id: string;
  email: string;
  departmentId: string | null;
  role: Role;
  permissions: PermissionKey[];
}

import type { PermissionKey } from '../constants/permissions.js';

/**
 * Shape of `request.user`, set by `JwtStrategy.validate()` after a valid
 * access token is presented. Permissions are flattened and embedded in the
 * JWT payload at login time (see `AuthService.buildAccessToken`) precisely
 * so `PermissionsGuard` never has to hit the database — a role/permission
 * change takes effect on next login/refresh, not mid-session. If that
 * staleness window ever becomes a problem, see
 * docs/adr/0003-permissions-model.md before reaching for a per-request DB
 * lookup.
 */
export interface AuthenticatedUser {
  id: string;
  email: string;
  departmentId: string | null;
  roles: string[];
  permissions: PermissionKey[];
}

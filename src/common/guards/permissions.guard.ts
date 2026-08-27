import { ForbiddenException, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/require-permissions.decorator.js';
import type { PermissionKey } from '../constants/permissions.js';
import type { AuthenticatedUser } from '../types/authenticated-user.interface.js';

/**
 * Second link in the guard chain, runs after `JwtAuthGuard`. Reads the
 * permissions declared via `@RequirePermissions(...)` on the handler/class
 * and requires `request.user.permissions` to be a superset (AND semantics).
 * A route with no `@RequirePermissions()` is allowed through — it only
 * needs a valid session, which `JwtAuthGuard` already enforced.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<PermissionKey[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
    const granted = new Set(user?.permissions ?? []);
    const missing = required.filter((permission) => !granted.has(permission));

    if (missing.length > 0) {
      throw new ForbiddenException(`Missing required permission(s): ${missing.join(', ')}`);
    }
    return true;
  }
}

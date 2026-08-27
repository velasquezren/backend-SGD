import { SetMetadata } from '@nestjs/common';
import type { PermissionKey } from '../constants/permissions.js';

export const PERMISSIONS_KEY = 'requiredPermissions';

/**
 * Declares which permission(s) a route needs. Read by `PermissionsGuard`,
 * which requires the current user to hold *all* of them (AND semantics —
 * if a route should accept any-of, say so explicitly in the route's
 * doc-comment, `PermissionsGuard` does not support OR groups today).
 *
 * @example
 * @RequirePermissions(PERMISSIONS.departments.create)
 * @Post()
 * create(@Body() dto: CreateDepartmentDto) { ... }
 */
export const RequirePermissions = (...permissions: PermissionKey[]) => SetMetadata(PERMISSIONS_KEY, permissions);

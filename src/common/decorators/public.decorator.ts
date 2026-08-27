import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marks a route as not requiring authentication. `JwtAuthGuard` (applied
 * globally via `APP_GUARD`) checks this metadata first and skips the JWT
 * check when present. Use only for truly public endpoints: login, refresh,
 * health check.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

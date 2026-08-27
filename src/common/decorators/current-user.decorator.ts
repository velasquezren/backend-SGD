import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthenticatedUser } from '../types/authenticated-user.interface.js';

/**
 * Injects the authenticated user (set on `request.user` by `JwtStrategy`)
 * into a controller method. Only valid behind `JwtAuthGuard` — on a
 * `@Public()` route `request.user` is undefined.
 *
 * @example
 * whoami(@CurrentUser() user: AuthenticatedUser) { return user; }
 */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
  const request = ctx.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
  return request.user;
});

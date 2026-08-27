import { Injectable, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

/**
 * First link in the guard chain (see docs/ARCHITECTURE.md § Request
 * lifecycle). Registered globally via `APP_GUARD` in `AppModule`, so every
 * route requires a valid access token unless annotated `@Public()`.
 *
 * Delegates the actual token verification to Passport's `jwt` strategy
 * (`JwtStrategy`, registered in `AuthModule`).
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  override canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }
    return super.canActivate(context);
  }
}

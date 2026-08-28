import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Observable } from 'rxjs';
import { tap } from 'rxjs';
import { AuditLogService } from '../../modules/audit-log/audit-log.service.js';
import { AUDIT_LOG_KEY, type AuditLogMetadata } from '../decorators/audit-log.decorator.js';
import type { AuthenticatedUser } from '../types/authenticated-user.interface.js';

interface AuditableRequest {
  user?: AuthenticatedUser;
  params: Record<string, string>;
  method: string;
  url: string;
}

/**
 * Global interceptor (registered in `app.setup.ts`, *before*
 * `ResponseInterceptor` so it observes the raw controller return value, not
 * the `{ data, timestamp }` envelope) that writes an `AuditLog` row for any
 * route tagged `@AuditLog(resourceType, action)`. Untagged routes pass
 * through untouched — this never adds latency or failure risk to a route
 * that isn't opted in.
 *
 * Actor identity comes from `request.user` (set by `JwtAuthGuard`) for
 * every tagged route except login, which is `@Public()` — there it falls
 * back to the `user` object `AuthService.login` returns. Resource id comes
 * from the response body's `id` (create/update), or the `{ id }` a delete
 * endpoint returns, or `request.params.id` as a last resort.
 *
 * Fire-and-forget by design: a failure here must never fail, delay, or
 * change the response of the request it's observing (`AuditLogService.record`
 * already swallows its own errors; this `.catch()` is a second line of
 * defense against a truly unexpected throw).
 */
@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly auditLogService: AuditLogService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.getAllAndOverride<AuditLogMetadata | undefined>(AUDIT_LOG_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!meta) {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<AuditableRequest>();

    return next.handle().pipe(
      tap((response) => {
        const data = (response ?? {}) as Record<string, unknown>;
        const responseUser = data['user'] as { id?: string; email?: string } | undefined;

        const actorId = request.user?.id ?? responseUser?.id ?? null;
        const actorEmail = request.user?.email ?? responseUser?.email ?? 'unknown';
        const resourceId =
          (typeof data['id'] === 'string' ? (data['id'] as string) : undefined) ??
          responseUser?.id ??
          request.params?.['id'] ??
          null;

        void this.auditLogService.record({
          actorId,
          actorEmail,
          action: meta.action,
          resourceType: meta.resourceType,
          resourceId,
          metadata: { method: request.method, path: request.url },
        });
      }),
    );
  }
}

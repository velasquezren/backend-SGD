import { SetMetadata } from '@nestjs/common';

export const AUDIT_LOG_KEY = 'auditLog';

export interface AuditLogMetadata {
  resourceType: string;
  /** `"resource:action"` — reuse the matching `PERMISSIONS.<resource>.<action>` string where one exists, so audit rows read the same as the permission catalog. */
  action: string;
}

/**
 * Tags a route for recording in the audit trail. Read by
 * `AuditLogInterceptor` (registered globally in `app.setup.ts`), which
 * writes an `AuditLog` row after a successful (2xx) response — a route
 * with no `@AuditLog()` is simply never recorded, same "opt-in metadata"
 * shape as `@RequirePermissions`/`@Public`.
 *
 * @example
 * @AuditLog('document', PERMISSIONS.documents.create)
 * @RequirePermissions(PERMISSIONS.documents.create)
 * @Post()
 * create(...) { ... }
 */
export const AuditLog = (resourceType: string, action: string) =>
  SetMetadata(AUDIT_LOG_KEY, { resourceType, action } satisfies AuditLogMetadata);

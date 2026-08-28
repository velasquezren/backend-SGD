import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import compression from 'compression';
import helmet from 'helmet';
import { AuditLogInterceptor } from './common/interceptors/audit-log.interceptor.js';
import type { AppConfigType } from './config/configuration.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { ResponseInterceptor } from './common/interceptors/response.interceptor.js';
import { AuditLogService } from './modules/audit-log/audit-log.service.js';

/**
 * Every cross-cutting `app.use*` call lives here, in one place, so
 * `main.ts` (real server) and `test/*.e2e-spec.ts` (supertest against an
 * in-memory Nest app) can never drift apart. If you add a new global
 * pipe/filter/interceptor/prefix, add it here — do not add it only to
 * `main.ts`, or e2e tests will silently stop exercising it.
 */
export function setupApp(app: INestApplication): INestApplication {
  app.setGlobalPrefix('api');

  // No CORS_ORIGIN set (local dev default): reflect any origin, same as
  // the old bare `enableCors()`. Set it in every real deployment — see
  // `.env.example` and `docs/DEPLOYMENT.md`; a wide-open CORS policy on a
  // publicly reachable API is a real gap, not a convenience.
  const { corsOrigins } = app.get(ConfigService).get<AppConfigType>('app')!;
  app.enableCors(corsOrigins ? { origin: corsOrigins } : undefined);

  app.use(helmet());
  app.use(compression());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  // Order matters: ResponseInterceptor first (outer) so it's the last thing
  // to touch the response, AuditLogInterceptor second (inner, closer to the
  // controller) so it reads the raw, unwrapped return value — see its
  // doc-comment. Both instances are resolved via `app.get()` rather than
  // `new`d directly so AuditLogInterceptor gets its real, DI-wired
  // `AuditLogService`.
  app.useGlobalInterceptors(new ResponseInterceptor(), new AuditLogInterceptor(app.get(Reflector), app.get(AuditLogService)));

  return app;
}

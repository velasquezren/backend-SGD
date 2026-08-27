import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { ResponseInterceptor } from './common/interceptors/response.interceptor.js';

/**
 * Every cross-cutting `app.use*` call lives here, in one place, so
 * `main.ts` (real server) and `test/*.e2e-spec.ts` (supertest against an
 * in-memory Nest app) can never drift apart. If you add a new global
 * pipe/filter/interceptor/prefix, add it here — do not add it only to
 * `main.ts`, or e2e tests will silently stop exercising it.
 */
export function setupApp(app: INestApplication): INestApplication {
  app.setGlobalPrefix('api');
  app.enableCors();

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new ResponseInterceptor());

  return app;
}

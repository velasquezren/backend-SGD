import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from './common/guards/permissions.guard.js';
import { appConfig, databaseConfig, jwtConfig, seedConfig } from './config/configuration.js';
import { validate } from './config/env.validation.js';
import { PrismaModule } from './database/prisma/prisma.module.js';
import { AuditLogModule } from './modules/audit-log/audit-log.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { DepartmentsModule } from './modules/departments/departments.module.js';
import { DocumentsModule } from './modules/documents/documents.module.js';
import { FoldersModule } from './modules/folders/folders.module.js';
import { UsersModule } from './modules/users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, databaseConfig, jwtConfig, seedConfig],
      validate,
    }),
    // Global default: 100 requests / minute per IP. Individual routes can
    // tighten this with `@Throttle(...)` (see `AuthController.login` for
    // the brute-force-protection case) — nothing loosens it above this.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    PrismaModule,
    AuthModule,
    UsersModule,
    DepartmentsModule,
    FoldersModule,
    DocumentsModule,
    AuditLogModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Chain of Responsibility, in registration order (see
    // docs/ARCHITECTURE.md): ThrottlerGuard first (cheap, no DB/JWT work —
    // reject an over-limit request before spending anything on it), then
    // JwtAuthGuard (authentication — populates request.user, or lets
    // @Public() routes through), then PermissionsGuard (authorization —
    // checks @RequirePermissions()).
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}

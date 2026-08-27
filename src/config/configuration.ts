import type { ConfigType } from '@nestjs/config';
import { registerAs } from '@nestjs/config';

/**
 * Typed, namespaced config factories consumed via `ConfigService.get`.
 * Keep raw `process.env` reads confined to this file and `env.validation.ts`.
 */
export const appConfig = registerAs('app', () => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 3000),
}));

export const databaseConfig = registerAs('database', () => ({
  url: process.env.DATABASE_URL!,
}));

export const jwtConfig = registerAs('jwt', () => ({
  accessSecret: process.env.JWT_ACCESS_SECRET!,
  accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
  refreshSecret: process.env.JWT_REFRESH_SECRET!,
  refreshTtl: process.env.JWT_REFRESH_TTL ?? '30d',
}));

export const seedConfig = registerAs('seed', () => ({
  adminEmail: process.env.SEED_ADMIN_EMAIL ?? 'admin@montalvo.local',
  adminPassword: process.env.SEED_ADMIN_PASSWORD ?? 'ChangeMe123!',
  adminFirstName: process.env.SEED_ADMIN_FIRST_NAME ?? 'Admin',
  adminLastName: process.env.SEED_ADMIN_LAST_NAME ?? 'Montalvo',
}));

export type AppConfigType = ConfigType<typeof appConfig>;
export type DatabaseConfigType = ConfigType<typeof databaseConfig>;
export type JwtConfigType = ConfigType<typeof jwtConfig>;
export type SeedConfigType = ConfigType<typeof seedConfig>;

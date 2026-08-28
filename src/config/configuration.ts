import type { ConfigType } from '@nestjs/config';
import { registerAs } from '@nestjs/config';

/**
 * Typed, namespaced config factories consumed via `ConfigService.get`.
 * Keep raw `process.env` reads confined to this file and `env.validation.ts`.
 */
/**
 * `undefined` — not an empty array — means "no allowlist configured."
 * Matters because `[]` is truthy in JS: `app.setup.ts` does
 * `corsOrigins ? { origin: corsOrigins } : undefined`, so an empty array
 * would allow *zero* origins instead of falling back to "allow any" —
 * exactly what a blank `CORS_ORIGIN=` (present but empty, as in
 * `.env.example`) would produce without this explicit length check.
 */
function parseCorsOrigins(value: string | undefined): string[] | undefined {
  const origins = value?.split(',').map((origin) => origin.trim()).filter(Boolean) ?? [];
  return origins.length > 0 ? origins : undefined;
}

export const appConfig = registerAs('app', () => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 3000),
  // Comma-separated allowlist, e.g. "https://sgd.example.com,https://sgd-staging.example.com".
  // Empty/unset (the local-dev default) means "reflect any origin" — see
  // `app.setup.ts`. Set this in every real deployment; a wide-open CORS
  // policy on a publicly reachable API is a real gap, not a convenience.
  corsOrigins: parseCorsOrigins(process.env.CORS_ORIGIN),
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

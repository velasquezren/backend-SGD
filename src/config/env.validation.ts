import { z } from 'zod';

// `ms`-style duration string (what @nestjs/jwt's `expiresIn` accepts), e.g. "15m", "30d", "1h".
const DURATION_RE = /^\d+(ms|s|m|h|d|w|y)$/;
const DURATION_MESSAGE = 'must be an ms-style duration, e.g. "15m" or "30d"';

/**
 * Single source of truth for every environment variable the backend reads.
 * `ConfigModule` validates `process.env` against this schema at boot
 * (see `config/configuration.ts`) — the app refuses to start with a bad or
 * missing env var instead of failing later at a random call site.
 *
 * Adding a new env var? Add it here first, then read it through
 * `ConfigService<AppConfig, true>` (never `process.env` directly outside
 * this file).
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  // Comma-separated allowlist of origins allowed to call this API. Optional
  // — undefined means "allow any origin" (fine for local dev, never for a
  // real deployment). See `configuration.ts`'s `appConfig.corsOrigins`.
  CORS_ORIGIN: z.string().optional(),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  JWT_ACCESS_TTL: z.string().regex(DURATION_RE, DURATION_MESSAGE).default('15m'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),
  JWT_REFRESH_TTL: z.string().regex(DURATION_RE, DURATION_MESSAGE).default('30d'),

  SEED_ADMIN_EMAIL: z.string().email().default('admin@montalvo.local'),
  SEED_ADMIN_PASSWORD: z.string().min(8).default('ChangeMe123!'),
  SEED_ADMIN_FIRST_NAME: z.string().default('Admin'),
  SEED_ADMIN_LAST_NAME: z.string().default('Montalvo'),
});

export type EnvVars = z.infer<typeof envSchema>;

/** Passed to `ConfigModule.forRoot({ validate })`. Throws on first boot. */
export function validate(config: Record<string, unknown>): EnvVars {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}

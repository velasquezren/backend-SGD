import { createHash } from 'node:crypto';

/**
 * Refresh tokens are already high-entropy, signed JWTs, so a fast SHA-256
 * digest (not argon2 — that would be needless latency on every refresh
 * call) is enough to avoid storing a directly-usable token in the
 * database. See `RefreshToken.tokenHash` in prisma/schema.prisma.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

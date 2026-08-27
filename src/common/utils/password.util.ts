import * as argon2 from 'argon2';

/**
 * Single place that decides the password-hashing algorithm/cost. Both
 * `UsersService.create` (setting a password) and `AuthService` (checking
 * one at login) go through here — never call `argon2` directly elsewhere.
 */
const ARGON2_OPTIONS: argon2.HashOptions = { type: argon2.argon2id };

export function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, ARGON2_OPTIONS);
}

export function verifyPassword(hash: string, plain: string): Promise<boolean> {
  return argon2.verify(hash, plain);
}

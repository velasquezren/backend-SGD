# ADR 0002 — Authentication: self-issued JWT (access + refresh)

**Status:** Accepted (2026-08-27)

## Context

Need to authenticate clinic employees. Options ranged from a fully
self-rolled session system to delegating to an external IdP (Auth0,
Keycloak). The user explicitly chose "JWT propio (access + refresh)" to
keep phase 1 simple and dependency-free.

## Decision

- **Passwords**: argon2id via `common/utils/password.util.ts`
  (`hashPassword`/`verifyPassword`) — the *only* place that calls `argon2`
  directly, so hashing parameters are centralized.
- **Access token**: short-lived JWT (`JWT_ACCESS_TTL`, default 15m), signed
  with `JWT_ACCESS_SECRET`. Payload embeds `sub`, `email`, `departmentId`,
  flattened `roles`, flattened `permissions` — stateless, no DB hit on
  `JwtStrategy.validate()`. See `docs/RBAC.md` for the staleness tradeoff
  this implies.
- **Refresh token**: longer-lived JWT (`JWT_REFRESH_TTL`, default 30d),
  signed with a **different** secret (`JWT_REFRESH_SECRET`) and a random
  `jti`. Its **SHA-256 hash** (not the token itself — see
  `common/utils/token-hash.util.ts`) is stored in the `RefreshToken` table
  with an expiry, so it can be looked up and revoked without keeping a
  directly-usable secret in the database.
- **Rotation on every refresh**: `AuthService.refresh()` verifies the JWT,
  looks up the stored hash, checks it isn't revoked/expired, **revokes it**,
  and issues a brand new access+refresh pair. A stolen-and-replayed refresh
  token becomes unusable the moment the legitimate client refreshes again
  (it's already revoked) — this is the minimum viable reuse-detection
  without a full session-management subsystem.
- **Logout** revokes the presented refresh token; deactivating/deleting a
  user (`UsersService.remove`/`update` with `isActive: false`) revokes
  *all* their outstanding refresh tokens. Access tokens already issued stay
  valid until they naturally expire — this is why the access TTL is kept
  short (15m default), not because it's arbitrary.
- **No separate Passport strategy for refresh.** Only the access token goes
  through Passport (`JwtStrategy`, used by the global `JwtAuthGuard`).
  Refresh is a plain `POST /auth/refresh { refreshToken }` handled directly
  in `AuthService`, which calls `jwtService.verifyAsync()` itself. This was
  simpler and more explicit than wiring a second strategy that extracts the
  token from the request body — there's no ecosystem benefit to Passport
  here since nothing else consumes a "refresh-authenticated request".

## Consequences

- Two JWT secrets must be set and **must differ** (`JWT_ACCESS_SECRET` ≠
  `JWT_REFRESH_SECRET`) — a leaked access token must not be usable to mint
  refresh tokens or vice versa. `env.validation.ts` only checks length
  today; if this ever matters enough, add a cross-field check there.
- `JwtModule.register({})` is registered with **no default secret/TTL** —
  every `sign`/`verify` call passes its own `secret`/`expiresIn` explicitly
  (see `AuthService`, `JwtStrategy`). Do not add a global default; it would
  silently apply to whichever call forgets to override it.
- A role/permission change does not take effect until the user's next
  refresh or re-login (see `docs/RBAC.md`).

## Alternatives considered

- **Sessions with a full revocable-session store**: the user explicitly
  chose the simpler option; revisit only if a real need for
  "see all my active sessions" / instant multi-device revocation shows up.
- **External IdP (Auth0/Keycloak/Cognito)**: more robust for SSO, but adds
  infrastructure and an external dependency phase 1 doesn't need.

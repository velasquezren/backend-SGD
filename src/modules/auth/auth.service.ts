import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { StringValue } from 'ms';
import { randomUUID } from 'node:crypto';
import type { PermissionKey } from '../../common/constants/permissions.js';
import { hashToken } from '../../common/utils/token-hash.util.js';
import { verifyPassword } from '../../common/utils/password.util.js';
import type { JwtConfigType } from '../../config/configuration.js';
import { PrismaService } from '../../database/prisma/prisma.service.js';
import type { UserForAuth } from '../users/users.service.js';
import { UsersService } from '../users/users.service.js';
import type { AccessTokenPayload } from './access-token-payload.interface.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RefreshTokenDto } from './dto/refresh-token.dto.js';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthenticatedProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  departmentId: string | null;
  roles: string[];
  permissions: PermissionKey[];
}

const INVALID_CREDENTIALS = 'Invalid credentials';
const INVALID_REFRESH_TOKEN = 'Invalid or expired refresh token';

@Injectable()
export class AuthService {
  private readonly jwtConfig: JwtConfigType;

  constructor(
    private readonly usersService: UsersService,
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    configService: ConfigService,
  ) {
    this.jwtConfig = configService.get<JwtConfigType>('jwt')!;
  }

  async login(dto: LoginDto): Promise<AuthTokens & { user: AuthenticatedProfile }> {
    const user = await this.usersService.findActiveByEmailForAuth(dto.email);
    if (!user || !(await verifyPassword(user.passwordHash, dto.password))) {
      // Same message either way — do not reveal whether the email exists.
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const tokens = await this.issueTokens(user);
    return { ...tokens, user: this.toProfile(user) };
  }

  /** Rotates the refresh token: the old one is revoked and a new pair is issued, so a stolen-and-reused token is detectable (it will already be revoked). */
  async refresh(dto: RefreshTokenDto): Promise<AuthTokens> {
    let payload: { sub: string };
    try {
      payload = await this.jwtService.verifyAsync<{ sub: string }>(dto.refreshToken, {
        secret: this.jwtConfig.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }

    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(dto.refreshToken) } });
    if (!stored || stored.userId !== payload.sub || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }

    const user = await this.usersService.findActiveByIdForAuth(stored.userId);
    if (!user) {
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }

    await this.prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
    return this.issueTokens(user);
  }

  /** Idempotent: revoking an already-revoked or unknown token is a no-op, so logout never leaks whether a token was valid. */
  async logout(dto: RefreshTokenDto): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(dto.refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async issueTokens(user: UserForAuth): Promise<AuthTokens> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      departmentId: user.departmentId,
      roles: this.flattenRoles(user),
      permissions: this.flattenPermissions(user),
    };
    // Cast: `expiresIn` is typed against `ms`'s template-literal `StringValue`
    // union, which a runtime env var can never structurally satisfy. Safe
    // here because `env.validation.ts` already rejects anything that isn't
    // an ms-style duration ("15m", "30d", ...) at boot.
    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.jwtConfig.accessSecret,
      expiresIn: this.jwtConfig.accessTtl as StringValue,
    });

    const refreshToken = await this.jwtService.signAsync(
      { sub: user.id, jti: randomUUID() },
      { secret: this.jwtConfig.refreshSecret, expiresIn: this.jwtConfig.refreshTtl as StringValue },
    );
    const { exp } = this.jwtService.decode<{ exp: number }>(refreshToken);
    await this.prisma.refreshToken.create({
      data: { userId: user.id, tokenHash: hashToken(refreshToken), expiresAt: new Date(exp * 1000) },
    });

    return { accessToken, refreshToken };
  }

  private flattenRoles(user: UserForAuth): string[] {
    return user.roles.map((r) => r.role.name);
  }

  private flattenPermissions(user: UserForAuth): PermissionKey[] {
    const keys = user.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.key));
    return Array.from(new Set(keys)) as PermissionKey[];
  }

  private toProfile(user: UserForAuth): AuthenticatedProfile {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      departmentId: user.departmentId,
      roles: this.flattenRoles(user),
      permissions: this.flattenPermissions(user),
    };
  }
}

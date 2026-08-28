import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword } from '../../common/utils/password.util.js';
import { createMockPrismaService, type MockPrismaService } from '../../testing/prisma-mock.util.js';
import { buildRefreshToken, buildUser } from '../../testing/fixtures.js';
import type { UserForAuth } from '../users/users.service.js';
import { AuthService } from './auth.service.js';

const jwtConfig = {
  accessSecret: 'access-secret-at-least-16-chars',
  accessTtl: '15m',
  refreshSecret: 'refresh-secret-at-least-16-chars',
  refreshTtl: '30d',
};

function buildUserForAuth(passwordHash: string, overrides: Partial<UserForAuth> = {}): UserForAuth {
  return buildUser({
    id: 'user-1',
    email: 'admin@montalvo.local',
    firstName: 'Admin',
    lastName: 'Montalvo',
    passwordHash,
    role: 'REVISOR', // ROLE_PERMISSIONS.REVISOR includes departments:read — matches the assertion below
    ...overrides,
  });
}

describe('AuthService', () => {
  let prisma: MockPrismaService;
  let usersService: { findActiveByEmailForAuth: ReturnType<typeof vi.fn>; findActiveByIdForAuth: ReturnType<typeof vi.fn> };
  let jwtService: { signAsync: ReturnType<typeof vi.fn>; verifyAsync: ReturnType<typeof vi.fn>; decode: ReturnType<typeof vi.fn> };
  let service: AuthService;

  beforeEach(() => {
    prisma = createMockPrismaService();
    usersService = { findActiveByEmailForAuth: vi.fn(), findActiveByIdForAuth: vi.fn() };
    jwtService = {
      signAsync: vi.fn().mockImplementation(async (_payload, opts) => `signed-with-${opts.secret}`),
      verifyAsync: vi.fn(),
      decode: vi.fn().mockReturnValue({ exp: Math.floor(Date.now() / 1000) + 3600 }),
    };
    const configService = { get: () => jwtConfig } as unknown as ConfigService;

    service = new AuthService(usersService as never, prisma, jwtService as never, configService);
  });

  describe('login', () => {
    it('rejects an unknown email without revealing that it does not exist', async () => {
      usersService.findActiveByEmailForAuth.mockResolvedValue(null);

      await expect(service.login({ email: 'nobody@montalvo.local', password: 'x' })).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('rejects a wrong password', async () => {
      const hash = await hashPassword('correct-password');
      usersService.findActiveByEmailForAuth.mockResolvedValue(buildUserForAuth(hash));

      await expect(
        service.login({ email: 'admin@montalvo.local', password: 'wrong-password' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('issues an access + refresh token pair on success and resolves permissions from the fixed role map', async () => {
      const hash = await hashPassword('correct-password');
      usersService.findActiveByEmailForAuth.mockResolvedValue(buildUserForAuth(hash));
      prisma.refreshToken.create.mockResolvedValue(buildRefreshToken());

      const result = await service.login({ email: 'admin@montalvo.local', password: 'correct-password' });

      expect(result.accessToken).toBe(`signed-with-${jwtConfig.accessSecret}`);
      expect(result.refreshToken).toBe(`signed-with-${jwtConfig.refreshSecret}`);
      expect(result.user.role).toBe('REVISOR');
      expect(result.user.permissions).toEqual(
        expect.arrayContaining(['departments:read', 'documents:read', 'documents:update']),
      );
      expect(prisma.refreshToken.create).toHaveBeenCalled();
    });
  });

  describe('refresh', () => {
    it('rejects a token that fails signature/expiry verification', async () => {
      jwtService.verifyAsync.mockRejectedValue(new Error('bad signature'));

      await expect(service.refresh({ refreshToken: 'garbage' })).rejects.toBeInstanceOf(UnauthorizedException);
      expect(prisma.refreshToken.findUnique).not.toHaveBeenCalled();
    });

    it('rejects a token that verifies but was already revoked', async () => {
      jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1' });
      prisma.refreshToken.findUnique.mockResolvedValue(
        buildRefreshToken({ id: 'rt-1', userId: 'user-1', revokedAt: new Date() }),
      );

      await expect(service.refresh({ refreshToken: 'stale' })).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('logout', () => {
    it('revokes the matching, still-valid refresh token', async () => {
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      await service.logout({ refreshToken: 'some-token' });

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: expect.any(String), revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });

  describe('changePassword', () => {
    it('rejects a wrong current password without touching the database', async () => {
      const hash = await hashPassword('correct-password');
      usersService.findActiveByIdForAuth.mockResolvedValue(buildUserForAuth(hash, { id: 'user-1' }));

      await expect(
        service.changePassword('user-1', { currentPassword: 'wrong', newPassword: 'new-password-123' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rehashes the password and revokes every outstanding refresh token, atomically', async () => {
      const hash = await hashPassword('correct-password');
      usersService.findActiveByIdForAuth.mockResolvedValue(buildUserForAuth(hash, { id: 'user-1' }));
      prisma.$transaction.mockResolvedValue([{}, { count: 2 }] as never);

      await service.changePassword('user-1', { currentPassword: 'correct-password', newPassword: 'new-password-123' });

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { passwordHash: expect.any(String) },
      });
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });
  });
});

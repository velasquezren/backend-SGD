import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { JwtConfigType } from '../../../config/configuration.js';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.interface.js';
import type { AccessTokenPayload } from '../access-token-payload.interface.js';

/**
 * Verifies the access token's signature/expiry (Passport does this before
 * `validate()` ever runs) and reshapes its payload into `AuthenticatedUser`
 * for `@CurrentUser()`. No database call here — see
 * `common/types/authenticated-user.interface.ts`.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(configService: ConfigService) {
    const { accessSecret } = configService.get<JwtConfigType>('jwt')!;
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: accessSecret,
    });
  }

  validate(payload: AccessTokenPayload): AuthenticatedUser {
    return {
      id: payload.sub,
      email: payload.email,
      departmentId: payload.departmentId,
      roles: payload.roles,
      permissions: payload.permissions,
    };
  }
}

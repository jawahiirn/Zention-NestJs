import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import jwtConfig from '../../../infrastructure/config/jwt.config';
import type { ConfigType } from '@nestjs/config';
import { Request } from 'express';
import { REQUEST_USER_KEY } from '../../../../common/constants/iam.constants';
import { RefreshTokenStoragePort } from '../../../application/ports/refresh-token-storage.port';

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    @Inject(jwtConfig.KEY)
    private readonly jwtConfiguration: ConfigType<typeof jwtConfig>,
    @Inject(RefreshTokenStoragePort)
    private readonly refreshTokenStorage: RefreshTokenStoragePort,
  ) { }

  // TODO: Sync Database with Redis
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const token = this.extractTokenFromHeader(request);
    if (!token) {
      throw new UnauthorizedException();
    }
    try {
      const payload = await this.jwtService.verifyAsync(
        token,
        this.jwtConfiguration,
      );

      // Refresh tokens share the signing secret; they are not access tokens.
      if (payload.refreshTokenId) {
        throw new UnauthorizedException();
      }

      const isSuspended = await this.refreshTokenStorage.isSuspended(
        payload.sub,
      );

      if (isSuspended) {
        throw new UnauthorizedException('User account is suspended');
      }

      request[REQUEST_USER_KEY] = payload;
    } catch {
      throw new UnauthorizedException();
    }
    return true;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [_, token] = request.headers.authorization?.split(' ') ?? [];
    return token;
  }
}

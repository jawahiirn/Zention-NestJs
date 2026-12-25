import {
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { ConfigService } from '@nestjs/config';
import { AuthenticationService } from './authentication.service';
import { UsersService } from '../../users/users.service';

@Injectable()
export class SocialAuthenticationService implements OnModuleInit {
  private oauth2Client: OAuth2Client;
  private readonly logger = new Logger(SocialAuthenticationService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly authService: AuthenticationService,
    private readonly usersService: UsersService,
  ) {}

  onModuleInit(): void {
    const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID');
    const clientSecret = this.configService.get<string>('GOOGLE_CLIENT_SECRET');
    this.oauth2Client = new OAuth2Client(clientId, clientSecret);
  }

  async authenticate(
    token: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    try {
      // Without an audience, a token issued to any Google app is accepted.
      const audience = this.configService.get<string>('GOOGLE_CLIENT_ID');
      if (!audience) {
        throw new UnauthorizedException('Google login is not configured.');
      }
      const loginTicket = await this.oauth2Client.verifyIdToken({
        idToken: token,
        audience,
      });
      const {
        name: fullName,
        sub: googleId,
        email,
        email_verified: emailVerified,
      } = loginTicket.getPayload() || {};

      if (!googleId || !email || !fullName || !emailVerified) {
        throw new UnauthorizedException(
          'Google login failed due to missing variables.',
        );
      }

      try {
        const user = await this.usersService.findByGoogleId(googleId);
        return this.authService.generateTokens(user);
      } catch (err) {
        if (err instanceof NotFoundException) {
          // CHECK IF EMAIL ALREADY EXISTS (GHOST OR LOCAL USER)
          const existingUser = await this.usersService.findByEmail(email);

          if (existingUser) {
            // MERGE GOOGLE ACCOUNT
            // Password sign-up never verifies the email, so someone else may
            // have set this password. Google has proven ownership: drop it.
            existingUser.password = null;
            existingUser.googleId = googleId;
            if (fullName) existingUser.fullName = fullName;
            existingUser.isActive = true;
            existingUser.isPending = false;
            await this.usersService.update(existingUser);
            return this.authService.generateTokens(existingUser);
          }

          // BRAND NEW USER
          const newUser = await this.usersService.create({
            email,
            fullName,
            googleId,
            isPending: false,
            isActive: true,
          });
          return this.authService.generateTokens(newUser);
        }
        throw err;
      }
    } catch (err) {
      const pgUniqueViolationErrorCode = '23505';
      if (err.code === pgUniqueViolationErrorCode) {
        throw new ConflictException();
      }
      if (err instanceof HttpException) {
        throw err;
      }
      // Library errors can echo the token, so log only the part before it.
      this.logger.warn(
        `Google sign-in failed: ${String(err.message).split(':')[0]}`,
      );
      throw new UnauthorizedException('Google sign-in failed');
    }
  }
}

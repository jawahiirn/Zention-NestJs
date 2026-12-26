import {
  Injectable,
  Inject,
  UnauthorizedException,
  ConflictException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { HashingService } from './ports/hashing.service';
import { SignUpCommand } from './commands/sign-up.command';
import { SignInCommand } from './commands/sign-in-command';
import { User } from '../../users/entities/user.entity';
import { JwtService } from '@nestjs/jwt';
import jwtConfig from '../infrastructure/config/jwt.config';
import type { ConfigType } from '@nestjs/config';
import { ActiveUserInterface } from '../../common/interfaces/active-user.interface';
import { RefreshTokenCommand } from './commands/refresh-token.command';
import { RefreshTokenStoragePort } from './ports/refresh-token-storage.port';
import { randomUUID } from 'node:crypto';
import { InvalidatedRefreshTokenError } from '../infrastructure/storage/refresh-token.storage';
import { UsersService } from '../../users/users.service';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { InvitationEntity } from '../../workspaces/invitations/entities/invitation.entity';
import { InvitationStatus } from '../../workspaces/enums/invitation-status.enum';
import { isInviteTokenValid } from '../../workspaces/invitations/invite-token';

@Injectable()
export class AuthenticationService {
  private readonly logger = new Logger(AuthenticationService.name);

  constructor(
    private readonly hashingService: HashingService,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    @Inject(jwtConfig.KEY)
    private readonly jwtConfiguration: ConfigType<typeof jwtConfig>,
    @Inject(RefreshTokenStoragePort)
    private readonly refreshTokenIdsStorage: RefreshTokenStoragePort,
    @InjectRepository(InvitationEntity)
    private readonly invitationsRepository: Repository<InvitationEntity>,
  ) {}

  async signUp(signUpDto: SignUpCommand): Promise<void> {
    const { email, password, fullName, inviteToken } = signUpDto;
    const hashedPassword = await this.hashingService.hash(password);

    const existingUser = await this.usersService.findByEmail(email);

    if (existingUser) {
      // Only an invited account that nobody has set up yet can be claimed.
      // isPending cannot tell: older sign-ups still have it set.
      if (existingUser.password || existingUser.googleId) {
        throw new ConflictException('User already exists');
      }
      await this.assertMayClaim(email, inviteToken);

      // ACTIVATE GHOST USER
      existingUser.password = hashedPassword;
      if (fullName) existingUser.fullName = fullName;
      existingUser.isActive = true;
      existingUser.isPending = false;
      existingUser.joinedAt = new Date();
      await this.usersService.update(existingUser);
      return;
    }

    await this.usersService.create(
      { email, password: hashedPassword, fullName },
      false,
    );
    this.logger.log(`User created: ${email}`);
  }

  private async assertMayClaim(email: string, inviteToken?: string) {
    const open = await this.invitationsRepository.find({
      where: {
        email,
        status: InvitationStatus.PENDING,
        workspace: { isActive: true },
      },
    });
    // With every invitation revoked or declined there is nothing to protect,
    // and the address must not stay locked forever.
    if (
      open.length > 0 &&
      !open.some((invitation) => isInviteTokenValid(invitation, inviteToken))
    ) {
      throw new ForbiddenException(
        'A valid invite link is required to set up this account',
      );
    }
  }

  async signIn(
    signInDto: SignInCommand,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const user = await this.usersService.findByEmail(signInDto.email);

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isEqual = user.password
      ? await this.hashingService.compare(signInDto.password, user.password)
      : false;

    if (!isEqual) {
      throw new UnauthorizedException('Invalid email or password');
    }

    this.logger.log(`User signed in: ${user.email}`);
    return await this.generateTokens(user);
  }

  async refreshTokens(refreshTokenDto: RefreshTokenCommand) {
    try {
      // sub = User ID
      const { sub, refreshTokenId } = await this.jwtService.verifyAsync<
        Pick<ActiveUserInterface, 'sub'> & { refreshTokenId: string }
      >(refreshTokenDto.refreshToken, {
        secret: this.jwtConfiguration.secret,
        audience: this.jwtConfiguration.audience,
        issuer: this.jwtConfiguration.issuer,
      });
      const user = await this.usersService.findById(sub);
      await this.refreshTokenIdsStorage.validate(user.id, refreshTokenId);
      await this.refreshTokenIdsStorage.invalidate(user.id);

      return await this.generateTokens(user);
    } catch (error) {
      if (error instanceof InvalidatedRefreshTokenError) {
        throw new UnauthorizedException('Access denied');
      }
      throw new UnauthorizedException();
    }
  }

  private async signToken<T>(userId: string, expiresIn: number, payload?: T) {
    return await this.jwtService.signAsync(
      {
        sub: userId,
        ...payload,
      },
      {
        audience: this.jwtConfiguration.audience,
        issuer: this.jwtConfiguration.issuer,
        secret: this.jwtConfiguration.secret,
        expiresIn: expiresIn,
      },
    );
  }

  async generateTokens(user: User) {
    const refreshTokenId = randomUUID();

    const [accessToken, refreshToken] = await Promise.all([
      this.signToken(user.id, this.jwtConfiguration.accessTokenTtl, {
        email: user.email,
      }),
      this.signToken(user.id, this.jwtConfiguration.refreshTokenTtl, {
        refreshTokenId,
      }),
    ]);

    await this.refreshTokenIdsStorage.insert(user.id, refreshTokenId);

    return {
      accessToken,
      refreshToken,
    };
  }
}

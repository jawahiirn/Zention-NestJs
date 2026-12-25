import { SocialAuthenticationService } from './application/social-authentication.service';
import { AccessTokenGuard } from './presenters/http/guards/access-token.guard';

describe('Google sign-in', () => {
  const setup = (payload: object) => {
    const existing = { password: 'hash-set-by-someone', googleId: null };
    const users = {
      findByGoogleId: jest.fn(),
      findByEmail: jest.fn().mockResolvedValue(existing),
      update: jest.fn(),
    };
    const { NotFoundException } = jest.requireActual('@nestjs/common');
    users.findByGoogleId.mockRejectedValue(new NotFoundException());
    const service = new SocialAuthenticationService(
      { get: () => 'our-client-id' } as any,
      { generateTokens: jest.fn().mockResolvedValue({}) } as any,
      users as any,
    );
    const verifyIdToken = jest
      .fn()
      .mockResolvedValue({ getPayload: () => payload });
    (service as any).oauth2Client = { verifyIdToken };
    return { service, verifyIdToken, existing };
  };
  const google = {
    sub: 'g1',
    email: 'a@b.test',
    name: 'A',
    email_verified: true,
  };

  it('only accepts tokens issued to this app', async () => {
    const { service, verifyIdToken } = setup(google);
    await service.authenticate('t');
    expect(verifyIdToken).toHaveBeenCalledWith({
      idToken: 't',
      audience: 'our-client-id',
    });
  });

  it('rejects an unverified email', async () => {
    const { service } = setup({ ...google, email_verified: false });
    await expect(service.authenticate('t')).rejects.toThrow();
  });

  it('drops an unverified password when linking Google', async () => {
    const { service, existing } = setup(google);
    await service.authenticate('t');
    expect(existing.password).toBeNull();
  });

  it('does not return internal error text to the caller', async () => {
    const { service, verifyIdToken } = setup(google);
    verifyIdToken.mockRejectedValue(new Error('Invalid signature: t.o.k'));
    await expect(service.authenticate('t')).rejects.toThrow(
      /^Google sign-in failed$/,
    );
  });
});

describe('access token guard', () => {
  const run = (payload: object) => {
    const guard = new AccessTokenGuard(
      { verifyAsync: jest.fn().mockResolvedValue(payload) } as any,
      {} as any,
      { isSuspended: jest.fn().mockResolvedValue(false) } as any,
    );
    const request = { headers: { authorization: 'Bearer x' } };
    return guard.canActivate({
      switchToHttp: () => ({ getRequest: () => request }),
    } as any);
  };

  it('accepts an access token and rejects a refresh token', async () => {
    await expect(run({ sub: '1', email: 'a@b.test' })).resolves.toBe(true);
    await expect(run({ sub: '1', refreshTokenId: 'r' })).rejects.toThrow();
  });
});

import { JwtService } from '@nestjs/jwt';
import { instanceToPlain } from 'class-transformer';
import { AuthenticationService } from './application/authentication.service';
import { SocialAuthenticationService } from './application/social-authentication.service';
import { UsersService } from '../users/users.service';
import { InvitationsService } from '../workspaces/invitations/invitations.service';
import { InvitationEntity } from '../workspaces/invitations/entities/invitation.entity';
import { InvitationStatus } from '../workspaces/enums/invitation-status.enum';
import { WorkspaceMemberRole as Role } from '../workspaces/enums/workspace-roles.enum';

const VICTIM = 'invited@x.test';

/* The real services over in-memory tables. */
const setup = () => {
  const users: any[] = [];
  const invitations: InvitationEntity[] = [];
  const members: any[] = [];
  let nextId = 0;

  const matches = (row: any, where: object): boolean =>
    Object.entries(where).every(([key, value]) =>
      value !== null && typeof value === 'object'
        ? matches(row[key] ?? {}, value)
        : row[key] === value,
    );

  const usersService = new UsersService(
    {
      findOne: async ({ where }) =>
        users.find((u) => matches(u, where)) ?? null,
      save: async (user) => {
        if (!users.includes(user)) {
          // The column default: isPending is true unless the code sets it.
          user.isPending ??= true;
          users.push(user);
        }
        return user;
      },
    } as any,
    { generate: () => String(++nextId) },
  );

  const invitationsRepository = {
    findOne: async ({ where }) =>
      invitations.find((i) => matches(i, where)) ?? null,
    find: async ({ where }) => invitations.filter((i) => matches(i, where)),
    create: (data) => Object.assign(new InvitationEntity(), data),
    save: async (invitation) => {
      if (!invitations.includes(invitation)) {
        invitation.id = `inv-${++nextId}`;
        invitation.workspace = { ...invitation.workspace, isActive: true };
        invitations.push(invitation);
      }
      return invitation;
    },
  } as any;

  const find = (workspaceId: string, userId: string) =>
    members.find((m) => m.workspaceId === workspaceId && m.userId === userId) ??
    null;
  const membersService = {
    findOneAccepted: async (w: string, u: string) => find(w, u),
    findOneValid: async (w: string, u: string) => {
      const member = find(w, u);
      if (!member) throw new Error('not a member');
      return member;
    },
    addMemberByUserId: async (workspaceId, userId, role) =>
      members.push({ workspaceId, userId, role }),
  } as any;

  const refreshTokens = { insert: jest.fn() } as any;
  const auth = new AuthenticationService(
    {
      hash: async (p: string) => `hash:${p}`,
      compare: async (p: string, hash: string) => hash === `hash:${p}`,
    } as any,
    usersService,
    new JwtService(),
    {
      secret: 's',
      audience: 'a',
      issuer: 'i',
      accessTokenTtl: 60,
      refreshTokenTtl: 60,
    } as any,
    refreshTokens,
    invitationsRepository,
  );
  const inviting = new InvitationsService(
    invitationsRepository,
    usersService,
    membersService,
  );

  const signUp = (email: string, password: string, inviteToken?: string) =>
    auth.signUp({ email, password, fullName: 'N', inviteToken });
  const userByEmail = (email: string) => users.find((u) => u.email === email);
  /* A workspace with one accepted member who can invite. */
  const addMember = (workspaceId: string, userId: string, role = Role.OWNER) =>
    members.push({ workspaceId, userId, role });
  const invite = (workspaceId = 'w', email = VICTIM, role = Role.MEMBER) =>
    inviting.inviteMember(workspaceId, email, `owner-of-${workspaceId}`, role);
  const answer = (
    invitation: InvitationEntity,
    status: InvitationStatus,
    token?: string,
    email = invitation.email,
  ) =>
    inviting.updateStatus(
      invitation.workspace.id,
      invitation.id,
      status,
      userByEmail(email)?.id,
      email,
      token,
    );
  const accept = (invitation: InvitationEntity, token?: string) =>
    answer(invitation, InvitationStatus.ACCEPTED, token);

  addMember('w', 'owner-of-w');

  return {
    auth,
    inviting,
    usersService,
    refreshTokens,
    members,
    signUp,
    userByEmail,
    addMember,
    invite,
    answer,
    accept,
  };
};

describe('claiming an invited email', () => {
  it('is refused without the invite link', async () => {
    const { signUp, invite, userByEmail, auth } = setup();
    await invite();

    await expect(signUp(VICTIM, 'stranger')).rejects.toThrow('invite link');
    await expect(signUp(VICTIM, 'stranger', 'guess')).rejects.toThrow(
      'invite link',
    );

    expect(userByEmail(VICTIM).password).toBeUndefined();
    await expect(
      auth.signIn({ email: VICTIM, password: 'stranger' }),
    ).rejects.toThrow();
  });

  it('is refused with a link for another email', async () => {
    const { signUp, invite } = setup();
    await invite();
    const other = await invite('w', 'other@x.test');

    await expect(signUp(VICTIM, 'stranger', other.token)).rejects.toThrow();
  });

  it('is refused once the link has expired', async () => {
    const { signUp, invite } = setup();
    const { token } = await invite();

    jest.useFakeTimers().setSystemTime(Date.now() + 8 * 24 * 60 * 60 * 1000);
    await expect(signUp(VICTIM, 'late-password', token)).rejects.toThrow();
    jest.useRealTimers();
  });

  it('gives no access to the invitation via a second workspace', async () => {
    const { signUp, invite, accept, addMember } = setup();
    const mine = await invite();
    addMember('stranger-ws', 'owner-of-stranger-ws');
    const theirs = await invite('stranger-ws');

    // A stranger can register the address with a link of their own, as they
    // could any address, but that link does not open this invitation.
    await signUp(VICTIM, 'stranger', theirs.token);
    await expect(accept(mine)).rejects.toThrow('invite link');
    await expect(accept(mine, theirs.token)).rejects.toThrow('invite link');
    expect(mine.status).toBe(InvitationStatus.PENDING);
  });

  it('cannot be done ahead of the invitation either', async () => {
    const { signUp, invite, accept } = setup();
    await signUp(VICTIM, 'stranger');
    const invitation = await invite();

    await expect(accept(invitation)).rejects.toThrow('invite link');
    expect(invitation.status).toBe(InvitationStatus.PENDING);
  });
});

describe('the legitimate invite path', () => {
  it('signs up, signs in and accepts with the link', async () => {
    const { auth, signUp, invite, accept, userByEmail } = setup();
    const invitation = await invite();
    const { token } = invitation;

    await signUp(VICTIM, 'real-password', token);
    expect(userByEmail(VICTIM).isPending).toBe(false);
    await expect(
      auth.signIn({ email: VICTIM, password: 'real-password' }),
    ).resolves.toHaveProperty('accessToken');
    await accept(invitation, token);

    expect(invitation.status).toBe(InvitationStatus.ACCEPTED);
    expect(invitation.tokenHash).toBeNull();
  });

  it('lets an existing account accept with the link', async () => {
    const { signUp, invite, accept } = setup();
    await signUp(VICTIM, 'real-password');
    const invitation = await invite();

    await accept(invitation, invitation.token);
    expect(invitation.status).toBe(InvitationStatus.ACCEPTED);
  });

  it('lets Google sign-in claim and accept without a link', async () => {
    const { auth, usersService, invite, accept, userByEmail } = setup();
    const invitation = await invite();
    const google = new SocialAuthenticationService(
      { get: () => 'client-id' } as any,
      auth,
      usersService,
    );
    (google as any).oauth2Client = {
      verifyIdToken: async () => ({
        getPayload: () => ({
          sub: 'g1',
          email: VICTIM,
          name: 'N',
          email_verified: true,
        }),
      }),
    };

    await google.authenticate('t');
    expect(userByEmail(VICTIM).googleId).toBe('g1');
    await accept(invitation);

    expect(invitation.status).toBe(InvitationStatus.ACCEPTED);
  });

  it('allows normal sign-up once the invitation is revoked', async () => {
    const { inviting, signUp, invite, accept } = setup();
    const invitation = await invite();
    const { token } = invitation;
    await inviting.updateStatus(
      'w',
      invitation.id,
      InvitationStatus.REVOKED,
      'owner-of-w',
      'owner@x.test',
    );

    await signUp(VICTIM, 'real-password');
    await expect(accept(invitation, token)).rejects.toThrow();
    expect(invitation.status).toBe(InvitationStatus.REVOKED);
  });
});

describe('signing up again with a registered email', () => {
  it('does not replace the password', async () => {
    const { signUp, userByEmail } = setup();
    await signUp('owner@x.test', 'owner-password');
    // Accounts made before this fix were left with isPending set.
    userByEmail('owner@x.test').isPending = true;

    await expect(signUp('owner@x.test', 'stranger')).rejects.toThrow(
      'User already exists',
    );
    expect(userByEmail('owner@x.test').password).toBe('hash:owner-password');
  });
});

describe('invite links', () => {
  it('never exposes the stored hash', async () => {
    const { invite } = setup();
    const plain = instanceToPlain(await invite());

    expect(plain.token).toEqual(expect.any(String));
    expect(plain).not.toHaveProperty('tokenHash');
  });

  it('can be replaced by the inviter, ending the old one', async () => {
    const { inviting, signUp, invite } = setup();
    const invitation = await invite();
    const old = invitation.token;

    const { token } = await inviting.createInviteLink(
      'w',
      invitation.id,
      'owner-of-w',
    );

    await expect(signUp(VICTIM, 'real-password', old)).rejects.toThrow();
    await signUp(VICTIM, 'real-password', token);
  });

  it.each([
    ['a member, for someone else’s invite', Role.MEMBER, Role.MEMBER],
    ['a guest', Role.GUEST, Role.GUEST],
    ['an admin, for an owner invite', Role.ADMIN, Role.OWNER],
  ])('cannot be replaced by %s', async (_, callerRole, invitedRole) => {
    const { inviting, addMember, invite } = setup();
    const invitation = await invite('w', VICTIM, invitedRole);
    addMember('w', 'caller', callerRole);

    await expect(
      inviting.createInviteLink('w', invitation.id, 'caller'),
    ).rejects.toThrow('permissions');
  });

  it('respects a role raised after the invite', async () => {
    const { inviting, members, addMember, invite, userByEmail } = setup();
    const invitation = await invite();
    addMember('w', 'admin', Role.ADMIN);
    members.find((m) => m.userId === userByEmail(VICTIM).id).role = Role.OWNER;

    await expect(
      inviting.createInviteLink('w', invitation.id, 'admin'),
    ).rejects.toThrow('permissions');
  });
});

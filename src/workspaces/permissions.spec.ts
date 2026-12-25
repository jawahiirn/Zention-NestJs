import { InvitationsService } from './invitations/invitations.service';
import { MembersService } from './members/members.service';
import { InvitationStatus } from './enums/invitation-status.enum';
import { WorkspaceMemberRole as Role } from './enums/workspace-roles.enum';

const member = (role: Role, userId: string) => ({ role, user: { id: userId } });

describe('member permissions', () => {
  const setup = (caller: Role, target: Role, targetUserId = 'target') => {
    const repo = { save: jest.fn((m) => m), remove: jest.fn() };
    const service = new MembersService(
      repo as any,
      { remove: jest.fn() } as any,
    );
    jest
      .spyOn(service, 'findById')
      .mockResolvedValue(member(target, targetUserId) as any);
    jest
      .spyOn(service, 'findOneAccepted')
      .mockResolvedValue(member(caller, 'caller') as any);
    return { service, repo };
  };

  it.each([Role.MEMBER, Role.GUEST])('%s cannot change roles', async (role) => {
    const { service, repo } = setup(role, role, 'caller');
    await expect(
      service.updateRole('w', 'm', Role.OWNER, 'caller'),
    ).rejects.toThrow();
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('admin cannot grant ownership', async () => {
    const { service } = setup(Role.ADMIN, Role.MEMBER);
    await expect(
      service.updateRole('w', 'm', Role.OWNER, 'caller'),
    ).rejects.toThrow();
  });

  it('member cannot remove someone else', async () => {
    const { service, repo } = setup(Role.MEMBER, Role.GUEST);
    await expect(service.remove('w', 'm', 'caller')).rejects.toThrow();
    expect(repo.remove).not.toHaveBeenCalled();
  });

  it('member can leave, owner can change roles', async () => {
    const leaving = setup(Role.MEMBER, Role.MEMBER, 'caller');
    await leaving.service.remove('w', 'm', 'caller');
    expect(leaving.repo.remove).toHaveBeenCalled();

    const owner = setup(Role.OWNER, Role.MEMBER);
    await owner.service.updateRole('w', 'm', Role.ADMIN, 'caller');
    expect(owner.repo.save).toHaveBeenCalled();
  });
});

describe('invitation permissions', () => {
  const setup = (inviterRole: Role, status = InvitationStatus.PENDING) => {
    const invitation = {
      email: 'a@b.test',
      status,
      workspace: { isActive: true },
    };
    const repo = {
      findOne: jest.fn().mockResolvedValue(invitation),
      create: jest.fn((i) => i),
      save: jest.fn((i) => i),
    };
    const users = {
      findByEmail: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'new' }),
      update: jest.fn(),
    };
    const members = {
      findOneAccepted: jest
        .fn()
        .mockResolvedValue(member(inviterRole, 'caller')),
      findOneValid: jest.fn().mockRejectedValue(new Error('none')),
      addMemberByUserId: jest.fn(),
    };
    return new InvitationsService(repo as any, users as any, members as any);
  };

  it.each([
    [Role.GUEST, Role.GUEST],
    [Role.MEMBER, Role.OWNER],
    [Role.ADMIN, Role.OWNER],
  ])('%s cannot invite a %s', async (inviter, invited) => {
    await expect(
      setup(inviter).inviteMember('w', 'a@b.test', 'caller', invited),
    ).rejects.toThrow();
  });

  it('owner can invite an admin', async () => {
    await expect(
      setup(Role.OWNER).inviteMember('w', 'a@b.test', 'caller', Role.ADMIN),
    ).resolves.toBeDefined();
  });

  it.each([InvitationStatus.REVOKED, InvitationStatus.DECLINED])(
    'a %s invitation cannot be accepted',
    async (status) => {
      await expect(
        setup(Role.MEMBER, status).updateStatus(
          'w',
          'i',
          InvitationStatus.ACCEPTED,
          'u',
          'a@b.test',
        ),
      ).rejects.toThrow();
    },
  );
});

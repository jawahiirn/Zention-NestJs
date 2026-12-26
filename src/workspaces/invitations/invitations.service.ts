import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { InvitationEntity } from './entities/invitation.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { InvitationStatus } from '../enums/invitation-status.enum';
import { User } from '../../users/entities/user.entity';
import { UsersService } from '../../users/users.service';
import { MembersService } from '../members/members.service';
import { WorkspaceMemberRole } from '../enums/workspace-roles.enum';
import { createInviteToken, isInviteTokenValid } from './invite-token';

const ROLE_RANK: Record<WorkspaceMemberRole, number> = {
  [WorkspaceMemberRole.GUEST]: 0,
  [WorkspaceMemberRole.MEMBER]: 1,
  [WorkspaceMemberRole.ADMIN]: 2,
  [WorkspaceMemberRole.OWNER]: 3,
};

@Injectable()
export class InvitationsService {
  constructor(
    @InjectRepository(InvitationEntity)
    private readonly invitationsRepository: Repository<InvitationEntity>,
    private readonly usersService: UsersService,
    private readonly membersService: MembersService,
  ) {}

  async updateStatus(
    workspaceId: string,
    invitationId: string,
    status: InvitationStatus,
    userId: string,
    userEmail: string,
    token?: string,
  ) {
    const invitation = await this.invitationsRepository.findOne({
      where: { id: invitationId, workspace: { id: workspaceId } },
      relations: ['workspace', 'invitedBy'],
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }
    if (!invitation.workspace.isActive) {
      throw new NotFoundException('Workspace not found or was deleted');
    }

    // Only a pending invitation can change. This stops revoked or declined
    // invitations being reused. Accepted members are removed via /members.
    if (
      status === InvitationStatus.PENDING ||
      invitation.status !== InvitationStatus.PENDING
    ) {
      throw new ForbiddenException('This invitation can no longer be changed');
    }

    if (
      status === InvitationStatus.ACCEPTED ||
      status === InvitationStatus.DECLINED
    ) {
      if (invitation.email !== userEmail) {
        throw new ForbiddenException(
          'You are not authorized or do not have sufficient permissions.',
        );
      }
    }

    if (status === InvitationStatus.REVOKED) {
      const isInviter = invitation.invitedBy?.id === userId;
      const isAdminOrOwner = await this.membersService
        .findOneAccepted(workspaceId, userId)
        .then(
          (member) =>
            !!member &&
            [WorkspaceMemberRole.OWNER, WorkspaceMemberRole.ADMIN].includes(
              member.role,
            ),
        )
        .catch(() => false);

      if (!isInviter && !isAdminOrOwner) {
        throw new ForbiddenException(
          'You are not authorized or do not have sufficient permissions.',
        );
      }
    }

    if (status === InvitationStatus.ACCEPTED) {
      const user = await this.usersService.findByEmail(invitation.email);
      // Password sign-up does not prove who owns an email, so it also needs
      // the link. Google sign-in does prove it.
      if (!user?.googleId && !isInviteTokenValid(invitation, token)) {
        throw new ForbiddenException(
          'A valid invite link is required to accept this invitation',
        );
      }
      if (user) {
        user.isPending = false;
        await this.usersService.update(user);
      }
    }

    invitation.status = status;
    // The link is single use.
    invitation.tokenHash = null;
    invitation.tokenExpiresAt = null;
    return this.invitationsRepository.save(invitation);
  }

  async inviteMember(
    workspaceId: string,
    email: string,
    inviterUserId: string,
    role: WorkspaceMemberRole = WorkspaceMemberRole.MEMBER,
  ) {
    const inviter = await this.membersService.findOneAccepted(
      workspaceId,
      inviterUserId,
    );
    if (
      !inviter ||
      inviter.role === WorkspaceMemberRole.GUEST ||
      ROLE_RANK[role] > ROLE_RANK[inviter.role]
    ) {
      throw new ForbiddenException('You cannot invite someone with this role');
    }

    let user = await this.usersService.findByEmail(email);

    // A second membership row would give the same person two roles.
    const alreadyMember =
      user &&
      (await this.membersService
        .findOneValid(workspaceId, user.id)
        .catch(() => null));
    if (alreadyMember) {
      throw new ConflictException('This person is already a member or invited');
    }

    if (!user) {
      user = await this.usersService.create({ email }, true);
    }

    const { token, ...storedToken } = createInviteToken();
    const invitation = await this.createInvitation(
      { email, workspaceId },
      inviterUserId,
      InvitationStatus.PENDING,
      role,
      storedToken,
    );

    await this.membersService.addMemberByUserId(
      workspaceId,
      user.id,
      role,
      invitation.id,
    );

    // The only time the token is readable: the inviter sends it on.
    return Object.assign(invitation, { token });
  }

  /* A new link for an open invitation. The previous one stops working. */
  async createInviteLink(
    workspaceId: string,
    invitationId: string,
    callerUserId: string,
  ) {
    const invitation = await this.invitationsRepository.findOne({
      where: { id: invitationId, workspace: { id: workspaceId } },
      relations: ['workspace', 'invitedBy'],
    });
    if (!invitation || !invitation.workspace.isActive) {
      throw new NotFoundException('Invitation not found');
    }
    if (invitation.status !== InvitationStatus.PENDING) {
      throw new ForbiddenException('This invitation can no longer be changed');
    }

    const caller = await this.membersService.findOneAccepted(
      workspaceId,
      callerUserId,
    );
    const user = await this.usersService.findByEmail(invitation.email);
    // The membership role, which may have been raised since the invite.
    const invited =
      user &&
      (await this.membersService
        .findOneValid(workspaceId, user.id)
        .catch(() => null));
    const role = invited?.role ?? invitation.role ?? WorkspaceMemberRole.MEMBER;

    // Holding the link can mean holding the account, so the same role limits
    // as inviting apply.
    if (
      !caller ||
      caller.role === WorkspaceMemberRole.GUEST ||
      ROLE_RANK[role] > ROLE_RANK[caller.role] ||
      (invitation.invitedBy?.id !== callerUserId &&
        ROLE_RANK[caller.role] < ROLE_RANK[WorkspaceMemberRole.ADMIN])
    ) {
      throw new ForbiddenException(
        'You are not authorized or do not have sufficient permissions.',
      );
    }

    const { token, ...storedToken } = createInviteToken();
    Object.assign(invitation, storedToken);
    await this.invitationsRepository.save(invitation);
    return Object.assign(invitation, { token });
  }

  createInvitation(
    createInvitationDto: CreateInvitationDto,
    inviterUserId: string,
    status: InvitationStatus = InvitationStatus.PENDING,
    role?: WorkspaceMemberRole,
    storedToken?: Pick<InvitationEntity, 'tokenHash' | 'tokenExpiresAt'>,
  ) {
    const { email, workspaceId } = createInvitationDto;
    const invitation = this.invitationsRepository.create({
      workspace: { id: workspaceId },
      email,
      invitedBy: { id: inviterUserId } as User,
      status,
      role: role ?? null,
      ...storedToken,
    });
    return this.invitationsRepository.save(invitation);
  }

  async findWorkspaceInvitations(workspaceId: string) {
    return this.invitationsRepository.find({
      where: { workspace: { id: workspaceId } },
      relations: ['workspace', 'invitedBy'],
    });
  }

  async findUserInvitations(email: string) {
    return this.invitationsRepository.find({
      where: {
        email,
        status: In([InvitationStatus.PENDING]),
        workspace: { isActive: true },
      },
      relations: ['workspace', 'invitedBy'],
    });
  }
}

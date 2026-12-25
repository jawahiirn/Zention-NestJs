import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { WorkspaceMemberEntity } from './entities/workspace-member.entity';
import { User } from '../../users/entities/user.entity';
import { WorkspaceMemberRole } from '../enums/workspace-roles.enum';
import { InvitationStatus } from '../enums/invitation-status.enum';
import { InvitationEntity } from '../invitations/entities/invitation.entity';

@Injectable()
export class MembersService {
  constructor(
    @InjectRepository(WorkspaceMemberEntity)
    private readonly membersRepository: Repository<WorkspaceMemberEntity>,
    @InjectRepository(InvitationEntity)
    private readonly invitationsRepository: Repository<InvitationEntity>,
  ) {}

  /*
   Return valid workspace member => Status Pending | Accepted
 */
  async findOneValid(workspaceId: string, userId: string) {
    const member = await this.membersRepository.findOne({
      where: {
        workspace: { id: workspaceId },
        user: { id: userId },
        invitation: {
          status: In([InvitationStatus.PENDING, InvitationStatus.ACCEPTED]),
        },
      },
    });

    if (!member) {
      throw new NotFoundException('User is not a member of this workspace');
    }

    return member;
  }

  /*
    Return valid workspace members => Status Pending | Accepted
  */
  async findAllValid(workspaceId: string) {
    return this.membersRepository.find({
      where: [
        { workspace: { id: workspaceId }, invitation: IsNull() },
        {
          workspace: { id: workspaceId },
          invitation: {
            status: In([InvitationStatus.PENDING, InvitationStatus.ACCEPTED]),
          },
        },
      ],
      relations: ['user', 'invitation'],
    });
  }

  async addMemberByUserId(
    workspaceId: string,
    userId: string,
    role: WorkspaceMemberRole,
    invitationId: string,
  ) {
    const member = this.membersRepository.create({
      workspace: { id: workspaceId },
      user: { id: userId } as User,
      role,
      invitation: { id: invitationId },
    });
    return this.membersRepository.save(member);
  }

  async findOneAccepted(workspaceId: string, userId: string) {
    return this.membersRepository.findOne({
      where: {
        workspace: { id: workspaceId },
        user: { id: userId },
        invitation: { status: InvitationStatus.ACCEPTED },
      },
    });
  }

  async findById(workspaceId: string, memberId: string) {
    const member = await this.membersRepository.findOne({
      where: [
        { id: memberId, workspace: { id: workspaceId }, invitation: IsNull() },
        {
          id: memberId,
          workspace: { id: workspaceId },
          invitation: {
            status: In([InvitationStatus.PENDING, InvitationStatus.ACCEPTED]),
          },
        },
      ],
      relations: ['user', 'invitation'],
    });

    if (!member) {
      throw new NotFoundException('Member not found');
    }

    return member;
  }

  private async assertCanModifyMember(
    workspaceId: string,
    memberId: string,
    callerUserId: string,
    allowSelf = false,
  ) {
    const [target, caller] = await Promise.all([
      this.findById(workspaceId, memberId),
      this.findOneAccepted(workspaceId, callerUserId),
    ]);
    const isSelf = allowSelf && target.user?.id === callerUserId;
    const isManager =
      caller?.role === WorkspaceMemberRole.OWNER ||
      caller?.role === WorkspaceMemberRole.ADMIN;

    if (!caller || (!isManager && !isSelf)) {
      throw new ForbiddenException(
        'Only owners and admins can manage members',
      );
    }

    if (target.role === WorkspaceMemberRole.OWNER) {
      throw new BadRequestException(
        'You do not have the permission for this operation',
      );
    }

    if (
      !isSelf &&
      caller.role === WorkspaceMemberRole.ADMIN &&
      target.role === WorkspaceMemberRole.ADMIN
    ) {
      throw new BadRequestException(
        'You do not have the permission for this operation',
      );
    }

    return target;
  }

  async updateRole(
    workspaceId: string,
    memberId: string,
    role: WorkspaceMemberRole,
    callerUserId: string,
  ) {
    const target = await this.assertCanModifyMember(
      workspaceId,
      memberId,
      callerUserId,
    );

    if (role === WorkspaceMemberRole.OWNER) {
      const caller = await this.findOneAccepted(workspaceId, callerUserId);
      if (caller?.role !== WorkspaceMemberRole.OWNER) {
        throw new ForbiddenException('Only an owner can grant ownership');
      }
    }

    target.role = role;
    return this.membersRepository.save(target);
  }

  async remove(workspaceId: string, memberId: string, callerUserId: string) {
    const target = await this.assertCanModifyMember(
      workspaceId,
      memberId,
      callerUserId,
      true, // members may remove themselves (leave)
    );
    await this.membersRepository.remove(target);
    if (target.invitation) {
      await this.invitationsRepository.remove(target.invitation); // need to inject InvitationEntity repo
    }
  }
}

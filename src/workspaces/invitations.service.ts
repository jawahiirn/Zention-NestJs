import { Injectable } from "@nestjs/common";
import { EntityManager, MoreThan } from "typeorm";
import { ApiError } from "../http/api-error.js";
import { isUuid } from "../http/parse.js";
import { inLockedWorkspace, memberOf, needRole, outranks } from "./access.js";
import { Invitation, INVITATION_DAYS } from "./invitation.entity.js";
import { Member, type Role } from "./member.entity.js";

@Injectable()
export class InvitationsService {
  constructor(private readonly db: EntityManager) {}

  /** `email` is in small letters. No email is sent: the inviter tells the person. */
  send(userId: string, workspaceId: string, email: string, role: Role): Promise<Invitation> {
    return inLockedWorkspace(this.db, workspaceId, userId, async (db, caller) => {
      if (outranks(role, caller.role)) {
        throw new ApiError("not_allowed", "Nobody can invite to a role higher than their own.");
      }
      const isMember = await db
        .createQueryBuilder(Member, "member")
        .innerJoin("member.user", "user")
        .where("member.workspaceId = :workspaceId AND lower(user.email) = :email", { workspaceId, email })
        .getExists();
      if (isMember) throw new ApiError("conflict", "This person is already a member.");
      if (await db.existsBy(Invitation, { workspaceId, email, expiresAt: MoreThan(new Date()) })) {
        throw new ApiError("conflict", "This person is already invited.");
      }
      // What is left can only be an invitation that ended.
      await db.delete(Invitation, { workspaceId, email });
      const expiresAt = new Date(Date.now() + INVITATION_DAYS * 24 * 60 * 60 * 1000);
      const { id } = await db.save(Invitation, { workspaceId, email, role, invitedById: userId, expiresAt });
      return db.findOneOrFail(Invitation, { where: { id }, relations: { invitedBy: true } });
    });
  }

  async list(userId: string, workspaceId: string): Promise<Invitation[]> {
    needRole(await memberOf(this.db, workspaceId, userId), "ADMIN");
    return this.db.find(Invitation, {
      where: { workspaceId, expiresAt: MoreThan(new Date()) },
      relations: { invitedBy: true },
      order: { expiresAt: "ASC" },
    });
  }

  async withdraw(userId: string, workspaceId: string, id: string) {
    const caller = await memberOf(this.db, workspaceId, userId);
    const invitation = isUuid(id) && (await this.db.findOneBy(Invitation, { id, workspaceId }));
    if (!invitation) throw new ApiError("not_found", "This invitation is no longer open.");
    if (invitation.invitedById !== userId) needRole(caller, "ADMIN");
    await this.db.delete(Invitation, id);
  }
}

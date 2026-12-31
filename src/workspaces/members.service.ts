import { Injectable } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { AccessLost } from "../access/access-lost.js";
import { ApiError } from "../http/api-error.js";
import { isUuid } from "../http/parse.js";
import { inLockedWorkspace, memberOf, needRole, outranks } from "./access.js";
import { Invitation } from "./invitation.entity.js";
import { Member, type Role } from "./member.entity.js";

@Injectable()
export class MembersService {
  constructor(
    private readonly db: EntityManager,
    private readonly accessLost: AccessLost,
  ) {}

  async list(userId: string, workspaceId: string): Promise<Member[]> {
    await memberOf(this.db, workspaceId, userId);
    return this.db.find(Member, { where: { workspaceId }, relations: { user: true }, order: { joinedAt: "ASC" } });
  }

  changeRole(userId: string, workspaceId: string, memberId: string, role: Role): Promise<Member> {
    return inLockedWorkspace(this.db, workspaceId, userId, async (db, caller) => {
      needRole(caller, "ADMIN");
      const target = await this.find(db, workspaceId, memberId);
      if (outranks(target.role, caller.role) || outranks(role, caller.role)) {
        throw new ApiError("not_allowed", "Nobody can change or give a role higher than their own.");
      }
      if (role !== "OWNER") await this.keepAnOwner(db, target);
      await db.update(Member, target.id, { role });
      return { ...target, role };
    });
  }

  /** Removes someone, or lets people leave by themselves, whatever their role. */
  async remove(userId: string, workspaceId: string, memberId: string): Promise<void> {
    const removed = await inLockedWorkspace(this.db, workspaceId, userId, async (db, caller) => {
      if (memberId !== caller.id) needRole(caller, "ADMIN");
      const target = await this.find(db, workspaceId, memberId);
      if (outranks(target.role, caller.role)) {
        throw new ApiError("not_allowed", "Nobody can remove someone with a role higher than their own.");
      }
      await this.keepAnOwner(db, target);
      await db.delete(Member, target.id);
      // Someone who was removed must not come back through an invitation they sent to themselves.
      if (target.id !== caller.id) await db.delete(Invitation, { workspaceId, invitedById: target.userId });
      return target.userId;
    });
    this.accessLost.tell((one) => one.userId === removed && one.workspaceId === workspaceId);
  }

  private async find(db: EntityManager, workspaceId: string, id: string): Promise<Member> {
    const member = isUuid(id) && (await db.findOne(Member, { where: { id, workspaceId }, relations: { user: true } }));
    if (!member) throw new ApiError("not_found", "This person is not a member.");
    return member;
  }

  /** Refuses to take away the last owner. Only safe while the workspace is locked. */
  private async keepAnOwner(db: EntityManager, { role, workspaceId }: Member) {
    if (role === "OWNER" && (await db.countBy(Member, { workspaceId, role: "OWNER" })) === 1) {
      throw new ApiError("conflict", "A workspace needs an owner. Make someone else an owner first.");
    }
  }
}

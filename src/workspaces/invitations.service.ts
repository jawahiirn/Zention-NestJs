import { Injectable } from "@nestjs/common";
import { EntityManager, MoreThan } from "typeorm";
import { User } from "../users/user.entity.js";
import { ApiError } from "../http/api-error.js";
import { isUuid } from "../http/parse.js";
import { inLockedWorkspace, memberOf, needRole, outranks } from "./access.js";
import { Invitation, INVITATION_DAYS } from "./invitation.entity.js";
import { Member, type Role } from "./member.entity.js";
import { notDeleted, Workspace } from "./workspace.entity.js";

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
    if (!invitation) throw noLongerOpen();
    if (invitation.invitedById !== userId) needRole(caller, "ADMIN");
    await this.close(this.db, id);
  }

  /** The open invitations sent to this person's address. */
  async listFor(userId: string): Promise<Invitation[]> {
    return this.db.find(Invitation, {
      where: { email: await this.emailOf(userId), expiresAt: MoreThan(new Date()), workspace: notDeleted },
      relations: { invitedBy: true, workspace: true },
      order: { expiresAt: "ASC" },
    });
  }

  /** Makes the invited person a member. */
  async accept(userId: string, id: string): Promise<Member> {
    const { workspaceId } = await this.findFor(this.db, userId, id);
    return this.db.transaction(async (db) => {
      const workspace = await db.findOne(Workspace, { where: { id: workspaceId }, lock: { mode: "pessimistic_write" } });
      const { role } = await this.findFor(db, userId, id);
      await this.close(db, id);
      // Someone who is a member already, after a change of email, keeps the role they have.
      await db.createQueryBuilder().insert().into(Member).values({ workspaceId, userId, role }).orIgnore().execute();
      return { ...(await db.findOneByOrFail(Member, { workspaceId, userId })), workspace: workspace! };
    });
  }

  async decline(userId: string, id: string) {
    await this.findFor(this.db, userId, id);
    await this.close(this.db, id);
  }

  /** Of an accept, a decline and a withdrawal at the same moment, only the one that deletes the row counts. */
  private async close(db: EntityManager, id: string) {
    const { affected } = await db.delete(Invitation, id);
    if (!affected) throw noLongerOpen();
  }

  /** An invitation for someone else is "not found" too, so ids cannot be probed. */
  private async findFor(db: EntityManager, userId: string, id: string): Promise<Invitation> {
    const email = await this.emailOf(userId);
    const open = { id, email, expiresAt: MoreThan(new Date()), workspace: notDeleted };
    const invitation = isUuid(id) && (await db.findOneBy(Invitation, open));
    if (!invitation) throw noLongerOpen();
    return invitation;
  }

  /** The address Google confirmed at the last sign-in, in small letters as invitations have it. */
  private async emailOf(userId: string): Promise<string> {
    const user = await this.db.findOneBy(User, { id: userId });
    if (!user) throw new ApiError("signed_out", "Please sign in.");
    return user.email.toLowerCase();
  }
}

const noLongerOpen = () => new ApiError("not_found", "This invitation is no longer open.");

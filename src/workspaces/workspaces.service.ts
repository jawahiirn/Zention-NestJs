import { Injectable } from "@nestjs/common";
import { EntityManager, MoreThan } from "typeorm";
import { AccessLost } from "../access/access-lost.js";
import { ApiError } from "../http/api-error.js";
import { isUuid } from "../http/parse.js";
import { inLockedWorkspace, memberOf, needRole } from "./access.js";
import { Member } from "./member.entity.js";
import { notDeleted, publicWorkspace, Workspace } from "./workspace.entity.js";

/** How long an owner can bring back a deleted workspace. */
const RESTORE_MS = 30 * 24 * 60 * 60 * 1000;

export type WorkspaceFields = Pick<Workspace, "name" | "icon" | "iconColor">;

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly db: EntityManager,
    private readonly accessLost: AccessLost,
  ) {}

  /** Makes the workspace and its first owner together, so none is ever without one. */
  create(userId: string, fields: Partial<WorkspaceFields>): Promise<Workspace> {
    return this.db.transaction(async (db) => {
      const workspace = await db.save(Workspace, { icon: null, iconColor: null, ...fields });
      await db.insert(Member, { workspaceId: workspace.id, userId, role: "OWNER" });
      return workspace as Workspace;
    });
  }

  async change(userId: string, id: string, fields: Partial<WorkspaceFields>): Promise<Workspace> {
    needRole(await memberOf(this.db, id, userId), "ADMIN");
    if (Object.keys(fields).length) await this.db.update(Workspace, id, fields);
    return this.db.findOneByOrFail(Workspace, { id });
  }

  /** Hides the workspace from everyone. `name` must match, so that nobody deletes the wrong one. */
  async delete(userId: string, id: string, name: string): Promise<void> {
    await inLockedWorkspace(this.db, id, userId, async (db, caller) => {
      needRole(caller, "OWNER");
      const { affected } = await db.update(Workspace, { id, name }, { deletedAt: new Date() });
      if (!affected) throw new ApiError("conflict", "The name does not match. Nothing was deleted.");
    });
    this.accessLost.tell((one) => one.workspaceId === id);
  }

  /** What this person, as an owner, can still bring back. The last deleted one comes first. */
  async listDeleted(userId: string) {
    const members = await this.db.find(Member, {
      where: { userId, role: "OWNER", workspace: { deletedAt: MoreThan(new Date(Date.now() - RESTORE_MS)) } },
      relations: { workspace: true },
      order: { workspace: { deletedAt: "DESC" } },
    });
    return members.map(({ workspace }) => ({
      workspace: publicWorkspace(workspace),
      deletedAt: workspace.deletedAt,
      restoreUntil: new Date(workspace.deletedAt!.getTime() + RESTORE_MS),
    }));
  }

  /** Restoring one that is not deleted changes nothing, so a device can safely ask twice. */
  async restore(userId: string, id: string): Promise<Workspace> {
    const where = { workspaceId: id, userId };
    const member = isUuid(id) && (await this.db.findOne(Member, { where, relations: { workspace: true } }));
    if (!member) throw new ApiError("not_a_member", "You are not a member of this workspace.");
    needRole(member, "OWNER");
    const { deletedAt } = member.workspace;
    if (deletedAt && deletedAt.getTime() + RESTORE_MS <= Date.now()) {
      throw new ApiError("not_found", "This workspace was deleted more than 30 days ago.");
    }
    await this.db.update(Workspace, id, { deletedAt: null });
    return { ...member.workspace, deletedAt: null };
  }

  /** The workspaces of one person, in the order they joined, for `GET /v1/me`. */
  async listFor(userId: string) {
    const members = await this.db.find(Member, {
      where: { userId, workspace: notDeleted },
      relations: { workspace: true },
      order: { joinedAt: "ASC" },
    });
    return members.map(({ workspace, role }) => ({ workspace: publicWorkspace(workspace), role }));
  }
}

import { Injectable } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { Member } from "./member.entity.js";
import { publicWorkspace, Workspace } from "./workspace.entity.js";

export type WorkspaceFields = Pick<Workspace, "name" | "icon" | "iconColor">;

@Injectable()
export class WorkspacesService {
  constructor(private readonly db: EntityManager) {}

  /** Makes the workspace and its first owner together, so none is ever without one. */
  create(userId: string, fields: Partial<WorkspaceFields>): Promise<Workspace> {
    return this.db.transaction(async (db) => {
      const workspace = await db.save(Workspace, { icon: null, iconColor: null, ...fields });
      await db.insert(Member, { workspaceId: workspace.id, userId, role: "OWNER" });
      return workspace as Workspace;
    });
  }

  /** The workspaces of one person, in the order they joined, for `GET /v1/me`. */
  async listFor(userId: string) {
    const members = await this.db.find(Member, {
      where: { userId },
      relations: { workspace: true },
      order: { joinedAt: "ASC" },
    });
    return members.map(({ workspace, role }) => ({ workspace: publicWorkspace(workspace), role }));
  }
}

import type { EntityManager } from "typeorm";
import { ApiError } from "../http/api-error.js";
import { isUuid } from "../http/parse.js";
import { Member, ROLES, type Role } from "./member.entity.js";
import { notDeleted, Workspace } from "./workspace.entity.js";

/**
 * The check every request about a workspace must pass. The answer is the same whether the
 * workspace exists or not, so ids cannot be probed.
 */
export async function memberOf(db: EntityManager, workspaceId: string, userId: string): Promise<Member> {
  const member = isUuid(workspaceId) && (await db.findOneBy(Member, { workspaceId, userId, workspace: notDeleted }));
  if (!member) throw new ApiError("not_a_member", "You are not a member of this workspace.");
  return member;
}

/**
 * For every change to who belongs to a workspace. Such changes wait for each other, so each one
 * sees the roles as they really are.
 */
export function inLockedWorkspace<T>(
  db: EntityManager,
  workspaceId: string,
  userId: string,
  work: (db: EntityManager, caller: Member) => Promise<T>,
): Promise<T> {
  return db.transaction(async (db) => {
    await memberOf(db, workspaceId, userId);
    await db.findOne(Workspace, { where: { id: workspaceId }, lock: { mode: "pessimistic_write" } });
    // Asked again: it may have changed while waiting for the lock.
    return work(db, await memberOf(db, workspaceId, userId));
  });
}

export const outranks = (one: Role, other: Role) => ROLES.indexOf(one) > ROLES.indexOf(other);

/** Refuses people whose role is lower than `least`. */
export function needRole(member: Member, least: Role) {
  if (outranks(least, member.role)) throw new ApiError("not_allowed", "Your role does not allow this.");
}

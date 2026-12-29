import { Injectable } from "@nestjs/common";
import { EntityManager, In } from "typeorm";
import { inLockedWorkspace } from "../workspaces/access.js";
import { Workspace } from "../workspaces/workspace.entity.js";
import { merge, type Row } from "./merge.js";
import { isValid, namesRow, type Op } from "./op.js";
import { StoredRow } from "./row.entity.js";

export type Result =
  | { opId: string; status: "ok" }
  | { opId: string; status: "refused"; code: "invalid"; row: Row | null };

@Injectable()
export class SyncService {
  constructor(private readonly db: EntityManager) {}

  /**
   * Applies changes in the order sent: all of them are saved together, or none is.
   *
   * The lock makes devices wait for each other. Without it two changes to one row could undo each
   * other, and a later position could become visible first, so that a device skips a change.
   */
  push(userId: string, workspaceId: string, ops: Op[]): Promise<Result[]> {
    return inLockedWorkspace(this.db, workspaceId, userId, async (db) => {
      const rows = await this.load(db, workspaceId, ops);
      const changed = new Map<string, Omit<StoredRow, "position">>();
      const results = ops.map((op): Result => {
        const { opId, collection, key } = op;
        const current = rows.get(idOf(op)) ?? null;
        // The device replaces its copy with this row, so it must be the real one.
        if (!isValid(op)) return { opId, status: "refused", code: "invalid", row: current };
        const row = merge(current, op);
        if (row !== current) {
          rows.set(idOf(op), row);
          changed.set(idOf(op), { workspaceId, collection, key, row });
        }
        return { opId, status: "ok" };
      });
      await this.save(db, workspaceId, [...changed.values()]);
      return results;
    });
  }

  /** The rows these ops are about, as they are now. */
  private async load(db: EntityManager, workspaceId: string, ops: Op[]): Promise<Map<string, Row>> {
    const keys = new Set(ops.filter(namesRow).map((op) => op.key));
    const stored = await db.findBy(StoredRow, { workspaceId, key: In([...keys]) });
    return new Map(stored.map((one) => [idOf(one), one.row]));
  }

  private async save(db: EntityManager, workspaceId: string, rows: Omit<StoredRow, "position">[]) {
    if (rows.length === 0) return;
    await db.increment(Workspace, { id: workspaceId }, "lastPosition", rows.length);
    const { lastPosition } = await db.findOneByOrFail(Workspace, { id: workspaceId });
    const before = lastPosition - rows.length;
    await db.upsert(
      StoredRow,
      // TypeORM's own type cannot describe a value whose fields are unknown.
      rows.map((row, i): object => ({ ...row, position: before + i + 1 })),
      ["workspaceId", "collection", "key"],
    );
  }
}

const idOf = ({ collection, key }: { collection: string; key: string }) => `${collection}/${key}`;

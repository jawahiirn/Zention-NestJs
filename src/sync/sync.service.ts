import { Injectable } from "@nestjs/common";
import { EntityManager, In, MoreThan } from "typeorm";
import { StoredDoc } from "../text/doc.entity.js";
import { TextServer } from "../text/text.server.js";
import { inLockedWorkspace, memberOf } from "../workspaces/access.js";
import { Workspace } from "../workspaces/workspace.entity.js";
import { gone, isGone, merge, type Row } from "./merge.js";
import { isAhead, isValid, namesRow, type Op } from "./op.js";
import { StoredRow } from "./row.entity.js";

export type Result =
  | { opId: string; status: "ok" }
  | { opId: string; status: "refused"; code: "invalid" | "clock_ahead" | "gone"; row: Row | null };

/** The most rows of one collection in one answer. */
const PAGE = 500;

/** What changed in one collection. `next` is the cursor to send next time, at once if `more`. */
export interface Changes {
  rows: Row[];
  next: string;
  more: boolean;
}

@Injectable()
export class SyncService {
  constructor(
    private readonly db: EntityManager,
    private readonly text: TextServer,
  ) {}

  /**
   * Applies changes in the order sent: all of them are saved together, or none is.
   *
   * The lock makes devices wait for each other. Without it two changes to one row could undo each
   * other, and a later position could become visible first, so that a device skips a change.
   */
  async push(userId: string, workspaceId: string, ops: Op[]): Promise<Result[]> {
    let rowsChanged = false;
    const results = await inLockedWorkspace(this.db, workspaceId, userId, async (db) => {
      const rows = await this.load(db, workspaceId, ops);
      const changed = new Map<string, Omit<StoredRow, "position">>();
      const results = ops.map((op): Result => {
        const { opId, collection, key } = op;
        const current = rows.get(idOf(op)) ?? null;
        // The device replaces its copy with this row, so it must be the real one.
        if (current && isGone(current)) return { opId, status: "refused", code: "gone", row: current };
        if (!isValid(op)) return { opId, status: "refused", code: "invalid", row: current };
        if (isAhead(op, Date.now())) return { opId, status: "refused", code: "clock_ahead", row: current };
        const row = merge(current, op);
        if (row !== current) {
          rows.set(idOf(op), row);
          changed.set(idOf(op), { workspaceId, collection, key, row });
        }
        return { opId, status: "ok" };
      });
      await this.save(db, workspaceId, [...changed.values()]);
      rowsChanged = changed.size > 0;
      return results;
    });
    // Only now can a device that hears this read the new rows.
    if (rowsChanged) this.text.rowsChanged(workspaceId);
    return results;
  }

  /** Erases rows in the trash, and their text, for good. Keys that are not in the trash are left alone. */
  async purge(userId: string, workspaceId: string, collection: string, keys: string[]): Promise<void> {
    const erased = await inLockedWorkspace(this.db, workspaceId, userId, async (db) => {
      const stored = await db.findBy(StoredRow, { workspaceId, collection, key: In(keys) });
      const trashed = stored.filter(({ row }) => row.deleted === true);
      await this.save(db, workspaceId, trashed.map(({ key }) => ({ workspaceId, collection, key, row: gone(key) })));
      if (trashed.length) await db.delete(StoredDoc, { workspaceId, collection, key: In(trashed.map(({ key }) => key)) });
      return trashed.map(({ key }) => `${workspaceId}/${collection}/${key}`);
    });
    if (!erased.length) return;
    this.text.closeDocuments(erased);
    this.text.rowsChanged(workspaceId);
  }

  /**
   * The rows that changed after each cursor, the oldest change first.
   *
   * Needs no lock. `push` holds the workspace until its positions are saved, so a position that can
   * be read here never has an earlier one still on its way, and a cursor cannot pass over a change.
   */
  async pull(userId: string, workspaceId: string, cursors: Record<string, string | null>) {
    await memberOf(this.db, workspaceId, userId);
    const collections: Record<string, Changes> = {};
    for (const [collection, cursor] of Object.entries(cursors)) {
      const stored = await this.db.find(StoredRow, {
        where: { workspaceId, collection, position: MoreThan(Number(cursor ?? 0)) },
        order: { position: "ASC" },
        // One more than we send, to know whether there is more.
        take: PAGE + 1,
      });
      const page = stored.slice(0, PAGE);
      const next = String(page.at(-1)?.position ?? cursor ?? 0);
      collections[collection] = { rows: page.map(({ row }) => row), next, more: stored.length > PAGE };
    }
    return collections;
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

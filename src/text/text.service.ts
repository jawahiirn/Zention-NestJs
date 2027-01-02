import { Injectable } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { SessionsService } from "../auth/sessions.service.js";
import { isGone } from "../sync/merge.js";
import { StoredRow } from "../sync/row.entity.js";
import { memberOf } from "../workspaces/access.js";
import { StoredDoc } from "./doc.entity.js";
import { changesOf, docName } from "./doc-name.js";

/** Hocuspocus sends `reason` to the device. */
const refuse = (reason: "signed_out" | "not_a_member" | "unknown_row") => Object.assign(new Error(reason), { reason });

/** Whether the row the text belongs to exists and was not permanently deleted. */
async function alive(db: EntityManager, where: Pick<StoredRow, "workspaceId" | "collection" | "key">, hold = false) {
  const stored = await db.findOne(StoredRow, { where, ...(hold && { lock: { mode: "pessimistic_read" as const } }) });
  return stored !== null && !isGone(stored.row);
}

/** Who may open a page's text, and where it is kept. */
@Injectable()
export class TextService {
  constructor(
    private readonly db: EntityManager,
    private readonly sessions: SessionsService,
  ) {}

  /** Checked for each document when it opens. */
  async open(ticket: string, name: string) {
    const caller = await this.sessions.holderOf(ticket).catch(() => {
      throw refuse("signed_out");
    });
    const doc = docName(name);
    const workspaceId = doc?.workspaceId ?? changesOf(name);
    if (!workspaceId) throw refuse("unknown_row");
    await memberOf(this.db, workspaceId, caller.userId).catch(() => {
      throw refuse("not_a_member");
    });
    // A page made offline: the device sends its rows and tries again.
    if (doc && !(await alive(this.db, doc))) throw refuse("unknown_row");
    return caller;
  }

  async load(name: string): Promise<Uint8Array | null> {
    const stored = await this.db.findOneBy(StoredDoc, docName(name)!);
    return stored?.state ?? null;
  }

  async save(name: string, state: Uint8Array) {
    const doc = docName(name)!;
    await this.db.transaction(async (db) => {
      // Holding the row makes a purge wait, so text cannot be written back after it was erased.
      if (await alive(db, doc, true)) await db.upsert(StoredDoc, { ...doc, state: Buffer.from(state) }, ["workspaceId", "collection", "key"]);
    });
  }
}

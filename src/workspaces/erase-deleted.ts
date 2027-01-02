import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from "@nestjs/common";
import { EntityManager } from "typeorm";

/** How long an owner can bring back a deleted workspace. */
export const RESTORE_MS = 30 * 24 * 60 * 60 * 1000;

/** The host puts an idle server to sleep, so this also runs at every start. */
const EVERY_MS = 6 * 60 * 60 * 1000;

/** What a workspace holds. The workspace and its members stay, so restoring late still answers `not_found`. */
const INSIDE = ["rows", "docs", "invitations"];

@Injectable()
export class EraseDeleted implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(private readonly db: EntityManager) {}

  async onApplicationBootstrap() {
    await this.erase();
    this.timer = setInterval(() => void this.erase().catch((e) => new Logger(EraseDeleted.name).error(e)), EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** Erases for good what was deleted 30 days ago or more. */
  async erase(now = Date.now()): Promise<void> {
    await this.db.transaction(async (db) => {
      for (const table of INSIDE) {
        await db.query(`DELETE FROM ${table} WHERE workspace_id IN (SELECT id FROM workspaces WHERE deleted_at <= $1)`, [new Date(now - RESTORE_MS)]);
      }
    });
  }
}

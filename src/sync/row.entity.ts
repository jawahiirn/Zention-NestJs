import { Column, Entity, PrimaryColumn } from "typeorm";
import type { Row } from "./merge.js";

/** One row of one collection, as it is now. */
@Entity("rows")
export class StoredRow {
  @PrimaryColumn({ type: "uuid", name: "workspace_id" })
  workspaceId!: string;

  @PrimaryColumn({ type: "text" })
  collection!: string;

  @PrimaryColumn({ type: "text" })
  key!: string;

  /** `json` and not `jsonb`: it keeps every text a device can send, and we never look inside. */
  @Column({ type: "json" })
  row!: Row;

  /** Grows with every change in the workspace, so a device can ask for what came after. */
  @Column({ type: "bigint", transformer: { to: (value) => value, from: Number } })
  position!: number;
}

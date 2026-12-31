import { Column, Entity, PrimaryColumn } from "typeorm";

/** The text of one page, as a Yjs document. We never look inside. */
@Entity("docs")
export class StoredDoc {
  @PrimaryColumn({ type: "uuid", name: "workspace_id" })
  workspaceId!: string;

  @PrimaryColumn({ type: "text" })
  collection!: string;

  @PrimaryColumn({ type: "text" })
  key!: string;

  @Column({ type: "bytea" })
  state!: Buffer;
}

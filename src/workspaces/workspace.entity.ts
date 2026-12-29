import { Column, Entity, IsNull, PrimaryGeneratedColumn } from "typeorm";

@Entity("workspaces")
export class Workspace {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "text" })
  name!: string;

  @Column({ type: "text", nullable: true })
  icon!: string | null;

  @Column({ type: "text", name: "icon_color", nullable: true })
  iconColor!: string | null;

  @Column({ type: "timestamptz", name: "created_at", default: () => "now()" })
  createdAt!: Date;

  /** Set when it was deleted. Nothing inside is touched, so it can be brought back. */
  @Column({ type: "timestamptz", name: "deleted_at", nullable: true })
  deletedAt!: Date | null;

  /** The highest position given to a changed row. Raised only while the workspace is locked. */
  @Column({ type: "bigint", name: "last_position", default: 0, transformer: { to: (value) => value, from: Number } })
  lastPosition!: number;
}

/** For every query that starts from a member or an invitation: skips deleted workspaces. */
export const notDeleted = { deletedAt: IsNull() };

/** What the contract shows of a workspace. */
export const publicWorkspace = ({ id, name, icon, iconColor }: Workspace) => ({ id, name, icon, iconColor });

import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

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
}

/** What the contract shows of a workspace. */
export const publicWorkspace = ({ id, name, icon, iconColor }: Workspace) => ({ id, name, icon, iconColor });

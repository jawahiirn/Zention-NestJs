import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from "typeorm";
import { publicUser } from "../users/users.service.js";
import { User } from "../users/user.entity.js";
import type { Role } from "./member.entity.js";
import { Workspace } from "./workspace.entity.js";

export const INVITATION_DAYS = 7;

/** An open invitation. Its row goes away when it is accepted, declined or withdrawn. */
@Entity("invitations")
export class Invitation {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "uuid", name: "workspace_id" })
  workspaceId!: string;

  @ManyToOne(() => Workspace)
  @JoinColumn({ name: "workspace_id" })
  workspace!: Workspace;

  /** In small letters, so that it matches however it was typed. */
  @Column({ type: "text" })
  email!: string;

  @Column({ type: "text" })
  role!: Role;

  @Column({ type: "uuid", name: "invited_by" })
  invitedById!: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: "invited_by" })
  invitedBy!: User;

  @Column({ type: "timestamptz", name: "expires_at" })
  expiresAt!: Date;
}

export const publicInvitation = ({ id, email, role, invitedBy, expiresAt }: Invitation) => ({
  id,
  email,
  role,
  invitedBy: publicUser(invitedBy),
  expiresAt,
});

import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

/** One signed-in device. */
@Entity("sessions")
export class Session {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "uuid", name: "user_id" })
  userId!: string;

  /** A name for people, such as "Chrome on Windows". */
  @Column({ type: "text" })
  device!: string;

  /** Hash of the newest refresh token. The token itself is never stored. */
  @Column({ type: "text", name: "refresh_hash" })
  refreshHash!: string;

  /** Hash of the one before it, which still works until the newest is used. */
  @Column({ type: "text", name: "previous_refresh_hash", nullable: true })
  previousRefreshHash!: string | null;

  @Column({ type: "timestamptz", name: "created_at", default: () => "now()" })
  createdAt!: Date;

  @Column({ type: "timestamptz", name: "last_used_at", default: () => "now()" })
  lastUsedAt!: Date;

  @Column({ type: "timestamptz", name: "expires_at" })
  expiresAt!: Date;
}

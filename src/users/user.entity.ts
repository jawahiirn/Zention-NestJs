import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

/** A person. The Google id says who it is; the email can change. */
@Entity("users")
export class User {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "text", name: "google_id", unique: true })
  googleId!: string;

  @Column({ type: "text" })
  email!: string;

  @Column({ type: "text" })
  name!: string;

  @Column({ type: "timestamptz", name: "created_at", default: () => "now()" })
  createdAt!: Date;
}

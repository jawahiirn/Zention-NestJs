import type { MigrationInterface, QueryRunner } from "typeorm";

export class CreateInvitations1767000300000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`
      CREATE TABLE invitations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
        email text NOT NULL,
        role text NOT NULL CHECK (role IN ('OWNER', 'ADMIN', 'MEMBER')),
        invited_by uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        expires_at timestamptz NOT NULL,
        UNIQUE (workspace_id, email)
      )`);
    await db.query("CREATE INDEX invitations_email ON invitations (email)");
  }

  async down(db: QueryRunner) {
    await db.query("DROP TABLE invitations");
  }
}

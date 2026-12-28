import type { MigrationInterface, QueryRunner } from "typeorm";

export class CreateSessions1767000100000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`
      CREATE TABLE sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        device text NOT NULL,
        refresh_hash text NOT NULL,
        previous_refresh_hash text,
        created_at timestamptz NOT NULL DEFAULT now(),
        last_used_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL
      )`);
    await db.query("CREATE INDEX sessions_user_id ON sessions (user_id)");
  }

  async down(db: QueryRunner) {
    await db.query("DROP TABLE sessions");
  }
}

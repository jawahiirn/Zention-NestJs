import type { MigrationInterface, QueryRunner } from "typeorm";

export class CreateUsers1767000000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    // The Google id identifies a person. The email can change, so it is not unique.
    await db.query(`
      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        google_id text NOT NULL UNIQUE,
        email text NOT NULL,
        name text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
  }

  async down(db: QueryRunner) {
    await db.query("DROP TABLE users");
  }
}

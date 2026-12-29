import type { MigrationInterface, QueryRunner } from "typeorm";

export class CreateRows1767000500000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query("ALTER TABLE workspaces ADD COLUMN last_position bigint NOT NULL DEFAULT 0");
    await db.query(`
      CREATE TABLE rows (
        workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
        collection text NOT NULL,
        key text NOT NULL,
        "row" json NOT NULL,
        position bigint NOT NULL,
        PRIMARY KEY (workspace_id, collection, key)
      )`);
    await db.query("CREATE UNIQUE INDEX rows_position ON rows (workspace_id, collection, position)");
  }

  async down(db: QueryRunner) {
    await db.query("DROP TABLE rows");
    await db.query("ALTER TABLE workspaces DROP COLUMN last_position");
  }
}

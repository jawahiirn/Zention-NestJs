import type { MigrationInterface, QueryRunner } from "typeorm";

export class CreateDocs1767000600000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`
      CREATE TABLE docs (
        workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
        collection text NOT NULL,
        key text NOT NULL,
        state bytea NOT NULL,
        PRIMARY KEY (workspace_id, collection, key)
      )`);
  }

  async down(db: QueryRunner) {
    await db.query("DROP TABLE docs");
  }
}

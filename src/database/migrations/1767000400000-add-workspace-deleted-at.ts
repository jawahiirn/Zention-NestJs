import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddWorkspaceDeletedAt1767000400000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query("ALTER TABLE workspaces ADD COLUMN deleted_at timestamptz");
  }

  async down(db: QueryRunner) {
    await db.query("ALTER TABLE workspaces DROP COLUMN deleted_at");
  }
}

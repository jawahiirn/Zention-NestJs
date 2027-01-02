import type { INestApplication } from "@nestjs/common";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { EraseDeleted } from "../src/workspaces/erase-deleted.js";
import { startApp } from "./support/app.js";
import { person, workspaceWith, type Person } from "./support/workspace.js";

const DAY = 24 * 60 * 60 * 1000;

let app: INestApplication;
let owner: Person;
beforeAll(async () => {
  app = await startApp();
  owner = await person(app, "owner");
});
afterAll(() => app?.close());

const sql = (query: string, values: unknown[]) => app.get(DataSource).query(query, values);

async function filled() {
  const { id, path } = await workspaceWith(app, [[owner, "OWNER"]]);
  await sql("INSERT INTO rows VALUES ($1, 'notes.items', 'a', '{}', 1)", [id]);
  await sql("INSERT INTO docs VALUES ($1, 'notes.items', 'a', '\\x00')", [id]);
  await sql("INSERT INTO invitations (workspace_id, email, role, invited_by, expires_at) VALUES ($1, 'x@example.com', 'MEMBER', $2, now())", [id, owner.userId]);
  return { id, path };
}
const held = async (id: string) =>
  Promise.all(["rows", "docs", "invitations", "members"].map(async (table) => (await sql(`SELECT 1 FROM ${table} WHERE workspace_id = $1`, [id])).length));

test("only what was deleted 30 days ago or more is erased", async () => {
  const [kept, deleted] = [await filled(), await filled()];
  await owner.send("delete", deleted.path, { name: "Shared" });
  await app.get(EraseDeleted).erase(Date.now() + 29 * DAY);
  expect(await held(deleted.id)).toEqual([1, 1, 1, 1]);
  await app.get(EraseDeleted).erase(Date.now() + 30 * DAY);
  expect(await held(deleted.id)).toEqual([0, 0, 0, 1]);
  expect(await held(kept.id)).toEqual([1, 1, 1, 1]);
});

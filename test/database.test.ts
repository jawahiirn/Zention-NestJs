import type { INestApplication } from "@nestjs/common";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { Session } from "../src/auth/session.entity.js";
import { loadConfig } from "../src/config.js";
import { migrations } from "../src/database/database.module.js";
import { User } from "../src/users/user.entity.js";
import { startApp } from "./support/app.js";

let app: INestApplication;
let db: DataSource;
beforeAll(async () => {
  app = await startApp();
  db = app.get(DataSource);
});
afterAll(() => app?.close());

const tables = async () =>
  (await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")).map(
    (row: { table_name: string }) => row.table_name,
  );

test("every migration runs at the start, and can be undone and repeated", async () => {
  expect(await tables()).toContain("users");
  for (const _ of migrations) await db.undoLastMigration();
  expect(await tables()).toEqual(["migrations"]);
  await db.runMigrations();
  expect(await tables()).toContain("users");
});

test("the tables fit the entities, and deleting a person ends their sessions", async () => {
  const changes = await db.driver.createSchemaBuilder().log();
  expect(changes.upQueries.map((change) => change.query).filter((query) => /COLUMN/.test(query))).toEqual([]);

  const users = db.getRepository(User);
  const sessions = db.getRepository(Session);
  const { id } = await users.save({ googleId: "g1", email: "ada@example.com", name: "Ada" });
  await sessions.save({ userId: id, device: "Test", refreshHash: "hash", expiresAt: new Date() });
  expect(await sessions.count()).toBe(1);
  await users.delete(id);
  expect(await sessions.count()).toBe(0);
});

test("every character can be stored", async () => {
  expect(await db.query("SHOW server_encoding")).toEqual([{ server_encoding: "UTF8" }]);
});

test("a missing setting is named", () => {
  expect(() => loadConfig({})).toThrow("DATABASE_URL is not set");
});

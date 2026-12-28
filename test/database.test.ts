import type { INestApplication } from "@nestjs/common";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { loadConfig } from "../src/config.js";
import { migrations } from "../src/database/database.module.js";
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

test("a missing setting is named", () => {
  expect(() => loadConfig({})).toThrow("DATABASE_URL is not set");
});

import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { TextService } from "../src/text/text.service.js";
import { startApp } from "./support/app.js";
import { person, workspaceWith, type Person } from "./support/workspace.js";

let app: INestApplication;
let ada: Person;
let eve: Person;
beforeAll(async () => {
  app = await startApp();
  ada = await person(app, "ada");
  eve = await person(app, "eve");
});
afterAll(() => app?.close());

const stamp = "0mjr3k2a1-0000-aaaaaaaa";
const collection = "notes.items";

test("only what is in the trash is erased, with its text, and it cannot come back", async () => {
  const { id, path } = await workspaceWith(app, [[ada, "OWNER"]]);
  const [trashed, kept] = [randomUUID(), randomUUID()];
  const write = (key: string, fields: object) => ada.send("post", `${path}/sync/push`, { ops: [{ opId: randomUUID(), collection, key, at: stamp, fields }] });
  await write(trashed, { title: "Old", deleted: true });
  await write(kept, { title: "New" });
  const text = app.get(TextService);
  const name = `${id}/${collection}/${trashed}`;
  await text.save(name, new Uint8Array([1]));

  expect((await eve.send("post", `${path}/purge`, { collection, keys: [trashed] })).status).toBe(403);
  expect((await ada.send("post", `${path}/purge`, { collection, keys: [trashed, kept] })).status).toBe(204);

  const pulled = await ada.send("post", `${path}/sync/pull`, { cursors: { [collection]: null } });
  expect(pulled.body.collections[collection].rows).toEqual([expect.objectContaining({ id: kept, title: "New" }), { id: trashed, _gone: true }]);
  expect((await write(trashed, { title: "Back" })).body.results[0].code).toBe("gone");

  await text.save(name, new Uint8Array([2]));
  expect(await app.get(DataSource).query("SELECT 1 FROM docs WHERE workspace_id = $1", [id])).toHaveLength(0);
});

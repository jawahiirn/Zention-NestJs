import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { Op } from "../src/sync/op.js";
import type { Changes } from "../src/sync/sync.service.js";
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

const team = () => workspaceWith(app, [[ada, "OWNER"]]);
const push = (path: string, ops: Op[]) => ada.send("post", `${path}/sync/push`, { ops });
const pull = (who: Person, path: string, cursors: unknown) => who.send("post", `${path}/sync/pull`, { cursors });
const notes = async (path: string, cursor: string | null): Promise<Changes> =>
  (await pull(ada, path, { "notes.items": cursor })).body.collections["notes.items"];

const at = "0mjr3k2a1-0000-aaaaaaaa";
const later = "0mjr3k2a1-0001-aaaaaaaa";
const op = (title: string, more: Partial<Op> = {}): Op => ({
  opId: randomUUID(), collection: "notes.items", key: randomUUID(), at, fields: { title }, ...more,
});
const titles = ({ rows }: Changes) => rows.map((row) => row.title);

test("sends whole rows of the collections asked for, and then only what changed", async () => {
  const { path } = await team();
  const [a, b] = [op("A"), op("B")];
  await push(path, [a, b, op("Tag", { collection: "notes.tags" })]);

  const { body } = await pull(ada, path, { "notes.items": null, "pages.items": null });
  expect(body.collections).toEqual({
    "notes.items": {
      rows: [a, b].map(({ key, fields }) => ({ id: key, ...fields, _at: { title: at } })),
      next: "2",
      more: false,
    },
    "pages.items": { rows: [], next: "0", more: false },
  });

  expect(await notes(path, "2")).toEqual({ rows: [], next: "2", more: false });
  await push(path, [{ ...a, at: later, fields: { title: "A2" } }]);
  const changes = await notes(path, "2");
  expect(titles(changes)).toEqual(["A2"]);
  expect(changes.next).toBe("4");
});

test("sends 500 rows at a time", async () => {
  const { path } = await team();
  const all = Array.from({ length: 501 }, (_, i) => op(`${i}`));
  for (let i = 0; i < all.length; i += 200) await push(path, all.slice(i, i + 200));

  const first = await notes(path, null);
  expect([first.rows.length, first.more]).toEqual([500, true]);
  const rest = await notes(path, first.next);
  expect([titles(rest), rest.more]).toEqual([["500"], false]);
});

test("a device that pulls while others write misses nothing", async () => {
  const { path } = await team();
  const written = Array.from({ length: 30 }, (_, i) => `${i}`);
  let done = false;
  const writing = Promise.all(written.map((title) => push(path, [op(title)]))).then(() => (done = true));

  const seen: unknown[] = [];
  let cursor: string | null = null;
  for (let last = false; !last; ) {
    last = done; // one more round after the last write
    const changes = await notes(path, cursor);
    seen.push(...titles(changes));
    cursor = changes.next;
  }
  await writing;
  expect(seen.sort()).toEqual(written.sort());
});

test("only members get rows", async () => {
  const { path } = await team();
  expect((await pull(eve, path, { "notes.items": null })).body.error.code).toBe("not_a_member");
});

test("refuses a cursor or a collection name it cannot read", async () => {
  const { path } = await team();
  const bad = [undefined, { "notes.items": "x" }, { "notes.items": "9".repeat(16) }, { "notes.items": 1 }, { Notes: null }];
  for (const cursors of bad) {
    expect((await pull(ada, path, cursors)).body.error.code).toBe("invalid_request");
  }
});

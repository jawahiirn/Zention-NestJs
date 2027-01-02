import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { INestApplication } from "@nestjs/common";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import type { Row } from "../src/sync/merge.js";
import type { Op } from "../src/sync/op.js";
import { StoredRow } from "../src/sync/row.entity.js";
import type { Result } from "../src/sync/sync.service.js";
import { startApp } from "./support/app.js";
import { person, workspaceWith, type Person } from "./support/workspace.js";

let app: INestApplication;
let ada: Person;
let bob: Person;
let eve: Person;
beforeAll(async () => {
  app = await startApp();
  ada = await person(app, "ada");
  bob = await person(app, "bob");
  eve = await person(app, "eve");
});
afterAll(() => app?.close());

const team = () => workspaceWith(app, [[ada, "OWNER"], [bob, "MEMBER"]]);
const push = (who: Person, path: string, ops: unknown) => who.send("post", `${path}/sync/push`, { ops });
const stored = (workspaceId: string) =>
  app.get(DataSource).getRepository(StoredRow).find({ where: { workspaceId }, order: { position: "ASC" } });

const stamp = (count: number, device = "aaaaaaaa") => `0mjr3k2a1-${String(count).padStart(4, "0")}-${device}`;
const op = (fields: Op["fields"], more: Partial<Op> = {}): Op => ({
  opId: randomUUID(), collection: "notes.items", key: randomUUID(), at: stamp(0), fields, ...more,
});

interface ServerCase { name: string; serverTime?: number; before?: { collection: string; row: Row }[]; ops: Op[]; results: Result[]; after: { collection: string; row: Row }[] }
const cases: ServerCase[] = JSON.parse(readFileSync("test/sync-cases.json", "utf8")).server;
const later = ["would_loop"]; // refusals that are parts of their own

describe("the contract's server cases", () => {
  const ready = cases.filter(({ results }) => !results.some((one) => "code" in one && later.includes(one.code)));
  test.each(ready)("$name", async ({ serverTime, before = [], ops, results, after }) => {
    const { id, path } = await team();
    for (const [i, { collection, row }] of before.entries()) await app.get(DataSource).getRepository(StoredRow).insert({ workspaceId: id, collection, key: row.id, row, position: i + 1 } as object);
    const clock = serverTime ? vi.spyOn(Date, "now").mockReturnValue(serverTime) : null;
    expect((await push(ada, path, ops)).body).toEqual({ results });
    clock?.mockRestore();
    expect((await stored(id)).map(({ collection, row }) => ({ collection, row }))).toEqual(after);
  });
});

test("every member can write, nobody else can", async () => {
  const { id, path } = await team();
  expect((await push(bob, path, [op({ title: "Hi" })])).status).toBe(200);
  expect((await push(eve, path, [op({ title: "Hi" })])).body.error.code).toBe("not_a_member");
  expect(await stored(id)).toHaveLength(1);
});

test("the same row id in another workspace or collection is another row", async () => {
  const [one, two] = [await team(), await team()];
  const change = op({ title: "A" });
  await push(ada, one.path, [change, { ...change, collection: "notes.tags", fields: { title: "Tag" } }]);
  await push(ada, two.path, [{ ...change, at: stamp(5), fields: { title: "Other" } }]);
  expect((await stored(one.id)).map(({ row }) => row.title)).toEqual(["A", "Tag"]);
});

test("a refused op does not stop the others, and answers with the row as it is", async () => {
  const { path } = await team();
  const first = op({ title: "A" });
  const { key } = first;
  const bad = [op({ "no spaces": 1 }, { key }), op({ x: 1 }, { key, at: "zzz" }), op({}, { key: "not-a-uuid\0" })];
  const { body } = await push(ada, path, [first, ...bad, op({ stage: 1 }, { key, at: stamp(1) })]);
  const row = { id: key, title: "A", _at: { title: stamp(0) } };
  expect(body.results.map((one: Result) => ("row" in one ? [one.code, one.row] : one.status))).toEqual([
    "ok", ["invalid", row], ["invalid", row], ["invalid", null], "ok",
  ]);
});

test("changes from many devices at the same moment are all kept", async () => {
  const { id, path } = await team();
  const key = randomUUID();
  const devices = Array.from({ length: 12 }, (_, i) => i);
  const answers = await Promise.all(
    devices.map((i) => push(i % 2 ? ada : bob, path, [op({ [`field${i}`]: i }, { key }), op({ own: i })])),
  );
  expect(answers.map((answer) => answer.status)).toEqual(devices.map(() => 200));
  const rows = await stored(id);
  expect(rows.find((one) => one.key === key)!.row).toMatchObject(Object.fromEntries(devices.map((i) => [`field${i}`, i])));
  expect(rows).toHaveLength(13);
});

test("a change moves its row to the end, a repeat does not", async () => {
  const { id, path } = await team();
  const [a, b] = [op({ title: "A" }), op({ title: "B" })];
  await push(ada, path, [a, b]);
  await push(ada, path, [a]);
  expect((await stored(id)).map((one) => [one.key, one.position])).toEqual([[a.key, 1], [b.key, 2]]);
  await push(ada, path, [{ ...a, at: stamp(1) }]);
  expect((await stored(id)).map((one) => [one.key, one.position])).toEqual([[b.key, 2], [a.key, 3]]);
});

test("keeps unusual text and values exactly", async () => {
  const { id, path } = await team();
  const fields = { text: "zero \0, half \ud800, 🌱", list: [1, { a: null }], empty: null, off: false };
  expect((await push(ada, path, [op(fields)])).status).toBe(200);
  expect((await stored(id))[0]!.row).toMatchObject(fields);
});

test("an unreadable request changes nothing", async () => {
  const { id, path } = await team();
  for (const ops of [undefined, "x", [op({ title: "A" }), { opId: "2" }]]) {
    expect((await push(ada, path, ops)).body.error.code).toBe("invalid_request");
  }
  expect(await stored(id)).toEqual([]);
});

test("a stamp up to five minutes ahead counts, more does not", async () => {
  const { path } = await team();
  const at = (ahead: number) => `${(Date.now() + ahead).toString(36).padStart(9, "0")}-0000-aaaaaaaa`;
  const ops = [op({ title: "A" }, { at: at(4 * 60_000) }), op({ title: "B" }, { at: at(6 * 60_000) })];
  const { body } = await push(ada, path, ops);
  expect(body.results.map((one: Result) => ("code" in one ? one.code : one.status))).toEqual(["ok", "clock_ahead"]);
});

test("takes 200 ops of up to 64 KB, and 1 MB in one request", async () => {
  const { id, path } = await team();
  const many = Array.from({ length: 201 }, () => op({ x: 1 }));
  expect((await push(ada, path, many)).body.error.code).toBe("too_large");
  expect((await push(ada, path, [op({ text: "x".repeat(2 ** 20) })])).body.error.code).toBe("too_large");
  const big = op({ text: "x".repeat(64 * 1024) });
  const fair = Array.from({ length: 10 }, () => op({ text: "x".repeat(60_000) }));
  const { body } = await push(ada, path, [big, ...fair]);
  expect(body.results.map((one: Result) => ("code" in one ? one.code : one.status))).toEqual(["invalid", ...fair.map(() => "ok")]);
  expect(await stored(id)).toHaveLength(10);
});

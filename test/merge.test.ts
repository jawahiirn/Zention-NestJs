import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { merge, type Change, type Row } from "../src/sync/merge.js";

interface MergeCase {
  name: string;
  before: Row | null;
  ops: Change[];
  after: Row;
}

// A copy of docs/api/sync-cases.json in the app's repository, which runs the same cases.
const cases: { merge: MergeCase[] } = JSON.parse(readFileSync("test/sync-cases.json", "utf8"));

const orders = <T>(list: T[]): T[][] =>
  list.length < 2 ? [list] : list.flatMap((one, i) => orders(list.toSpliced(i, 1)).map((rest) => [one, ...rest]));
const mergeAll = (row: Row | null, changes: Change[]) => changes.reduce(merge, row);

describe("the contract's cases, in every order and repeated", () => {
  test.each(cases.merge)("$name", ({ before, ops, after }) => {
    for (const order of orders(ops)) {
      const once = mergeAll(before, order);
      expect(once).toEqual(after);
      expect(mergeAll(once, order)).toBe(once);
    }
  });
});

const change = (at: string, fields: Change["fields"]): Change => ({ key: "k", at, fields });

test("the row it is given is never altered", () => {
  const row = merge(null, change("1", { title: "A" }));
  const before = structuredClone(row);
  expect(merge(row, change("2", { title: "B" }))).not.toBe(row);
  expect(row).toEqual(before);
});

test("a field may have the name of something every object has", () => {
  const row = merge(merge(null, change("1", { title: "A" })), change("2", { toString: "x", valueOf: 1 }));
  expect(JSON.parse(JSON.stringify(row))).toEqual({
    id: "k", title: "A", toString: "x", valueOf: 1, _at: { title: "1", toString: "2", valueOf: "2" },
  });
});

test("a harmful name does nothing", () => {
  const row = merge(null, change("1", JSON.parse('{"__proto__":{"admin":true},"title":"A"}')));
  expect(row.admin).toBeUndefined();
  expect(Object.keys(row)).toEqual(["id", "title", "_at"]);
});

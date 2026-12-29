import type { INestApplication } from "@nestjs/common";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { startApp } from "./support/app.js";
import { person, workspaceWith, type Person } from "./support/workspace.js";

const DAY = 24 * 60 * 60 * 1000;

let app: INestApplication;
let owner: Person;
let admin: Person;
let stranger: Person;
beforeAll(async () => {
  app = await startApp();
  owner = await person(app, "owner");
  admin = await person(app, "admin");
  stranger = await person(app, "stranger");
});
afterAll(() => app?.close());
afterEach(() => void vi.useRealTimers());

async function deleted() {
  const { id, path } = await workspaceWith(app, [[owner, "OWNER"], [admin, "ADMIN"]]);
  await owner.send("delete", path, { name: "Shared" });
  return { id, path };
}
const restore = (who: Person, path: string) => who.send("post", `${path}/restore`);
const bin = async (who: Person) => (await who.send("get", "/v1/me/deleted-workspaces")).body;
const idsIn = async (who: Person) => (await bin(who)).map((one: { workspace: { id: string } }) => one.workspace.id);

async function later(ms: number) {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });
  await owner.send("post", "/v1/auth/refresh");
}

test("an owner sees what was deleted and until when it can come back", async () => {
  const { id } = await deleted();
  const [entry] = await bin(owner);
  expect(entry).toEqual({
    workspace: { id, name: "Shared", icon: null, iconColor: null },
    deletedAt: expect.any(String),
    restoreUntil: expect.any(String),
  });
  expect(Date.parse(entry.restoreUntil) - Date.parse(entry.deletedAt)).toBe(30 * DAY);
});

test("restoring opens it for everyone again, and asking twice is fine", async () => {
  const { id, path } = await deleted();
  for (let i = 0; i < 2; i++) {
    const response = await restore(owner, path);
    expect([response.status, response.body.workspace]).toEqual([200, { id, name: "Shared", icon: null, iconColor: null }]);
  }
  expect((await admin.send("get", `${path}/members`)).body).toHaveLength(2);
  expect(await idsIn(owner)).not.toContain(id);
});

test("only owners see it and can restore it", async () => {
  const { id, path } = await deleted();
  expect((await restore(admin, path)).body.error.code).toBe("not_allowed");
  expect((await restore(stranger, path)).body.error.code).toBe("not_a_member");
  expect((await restore(stranger, "/v1/workspaces/nonsense")).body.error.code).toBe("not_a_member");
  expect(await idsIn(admin)).toEqual([]);
  expect(await idsIn(owner)).toContain(id);
});

test("it works on day 29 and no longer after 30 days", async () => {
  const [early, late] = [await deleted(), await deleted()];
  await later(29 * DAY);
  expect((await restore(owner, early.path)).status).toBe(200);
  await later(DAY + 60_000);
  expect(await idsIn(owner)).not.toContain(late.id);
  expect((await restore(owner, late.path)).body.error.code).toBe("not_found");
});

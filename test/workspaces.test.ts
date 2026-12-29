import type { INestApplication } from "@nestjs/common";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startApp } from "./support/app.js";
import { Browser } from "./support/browser.js";

let app: INestApplication;
let ada: Browser;
let eve: Browser;
beforeAll(async () => {
  app = await startApp();
  [ada, eve] = [new Browser(app), new Browser(app)];
  await ada.signIn("ada");
  await eve.signIn("eve");
});
afterAll(() => app?.close());

const create = async (name: string) => (await ada.send("post", "/v1/workspaces", { name })).body.workspace;
const list = async (person: Browser) => (await person.send("get", "/v1/me")).body.workspaces;

test("whoever creates a workspace owns it, and only they see it", async () => {
  const response = await ada.send("post", "/v1/workspaces", { name: " Notes ", icon: "book", iconColor: "red" });
  expect(response.status).toBe(201);
  const { workspace } = response.body;
  expect(workspace).toEqual({ id: expect.any(String), name: "Notes", icon: "book", iconColor: "red" });
  expect(await list(ada)).toEqual([{ workspace, role: "OWNER" }]);
  expect(await list(eve)).toEqual([]);
});

test("changes only what is sent, and can clear the icon", async () => {
  const { id } = await create("Old");
  const path = `/v1/workspaces/${id}`;
  await ada.send("patch", path, { icon: "star" });
  expect((await ada.send("patch", path, { name: "New" })).body.workspace).toMatchObject({ name: "New", icon: "star" });
  expect((await ada.send("patch", path, { icon: null })).body.workspace).toMatchObject({ name: "New", icon: null });
  expect((await ada.send("patch", path, { unknown: 1 })).status).toBe(200);
});

test("a stranger gets the same answer for a real, a made-up and a broken id", async () => {
  const { id } = await create("Private");
  for (const ws of [id, "00000000-0000-4000-8000-000000000000", "nonsense"]) {
    const response = await eve.send("patch", `/v1/workspaces/${ws}`, { name: "Mine" });
    expect([response.status, response.body.error.code]).toEqual([403, "not_a_member"]);
  }
});

test("a plain member cannot change it, an admin can", async () => {
  const { id } = await create("Shared");
  const db = app.get(DataSource);
  const join = (role: string) =>
    db.query(
      `INSERT INTO members (workspace_id, user_id, role) SELECT $1, id, $2 FROM users WHERE google_id = 'eve'
       ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = $2`,
      [id, role],
    );
  await join("MEMBER");
  expect((await eve.send("patch", `/v1/workspaces/${id}`, { name: "X" })).body.error.code).toBe("not_allowed");
  await join("ADMIN");
  expect((await eve.send("patch", `/v1/workspaces/${id}`, { name: "X" })).status).toBe(200);
});

test("refuses a missing, empty, too long or unreadable name", async () => {
  for (const name of [undefined, "  ", "x".repeat(101), 5, "a\0b"]) {
    expect((await ada.send("post", "/v1/workspaces", { name })).body.error?.code).toBe("invalid_request");
  }
});

test("needs a sign-in", async () => {
  expect((await new Browser(app).send("post", "/v1/workspaces", { name: "X" })).status).toBe(401);
});

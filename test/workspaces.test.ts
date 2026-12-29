import type { INestApplication } from "@nestjs/common";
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

const list = async (person: Browser) => (await person.send("get", "/v1/me")).body.workspaces;

test("whoever creates a workspace owns it, and only they see it", async () => {
  const response = await ada.send("post", "/v1/workspaces", { name: " Notes ", icon: "book", iconColor: "red" });
  expect(response.status).toBe(201);
  const { workspace } = response.body;
  expect(workspace).toEqual({ id: expect.any(String), name: "Notes", icon: "book", iconColor: "red" });
  expect(await list(ada)).toEqual([{ workspace, role: "OWNER" }]);
  expect(await list(eve)).toEqual([]);
});

test("refuses a missing, empty, too long or unreadable name", async () => {
  for (const name of [undefined, "  ", "x".repeat(101), 5, "a\0b"]) {
    expect((await ada.send("post", "/v1/workspaces", { name })).body.error?.code).toBe("invalid_request");
  }
});

test("needs a sign-in", async () => {
  expect((await new Browser(app).send("post", "/v1/workspaces", { name: "X" })).status).toBe(401);
});

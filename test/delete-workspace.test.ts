import type { INestApplication } from "@nestjs/common";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startApp } from "./support/app.js";
import { person, workspaceWith, type Person } from "./support/workspace.js";

let app: INestApplication;
let owner: Person;
let admin: Person;
let guest: Person;
beforeAll(async () => {
  app = await startApp();
  owner = await person(app, "owner");
  admin = await person(app, "admin");
  guest = await person(app, "guest");
});
afterAll(() => app?.close());

const team = () => workspaceWith(app, [[owner, "OWNER"], [admin, "ADMIN"]]);
const listed = async (who: Person, id: string) =>
  (await who.send("get", "/v1/me")).body.workspaces.some((one: { workspace: { id: string } }) => one.workspace.id === id);

test("only an owner can delete it, and only by giving its exact name", async () => {
  const { id, path } = await team();
  expect((await admin.send("delete", path, { name: "Shared" })).body.error.code).toBe("not_allowed");
  expect((await guest.send("delete", path, { name: "Shared" })).body.error.code).toBe("not_a_member");
  expect((await owner.send("delete", path, { name: "shared" })).body.error.code).toBe("conflict");
  expect((await owner.send("delete", path)).body.error.code).toBe("invalid_request");
  expect(await listed(owner, id)).toBe(true);
  expect((await owner.send("delete", path, { name: "Shared" })).status).toBe(204);
});

test("a deleted workspace is closed to everyone, and nothing in it is lost", async () => {
  const { id, path } = await team();
  const { body: invitation } = await owner.send("post", `${path}/invitations`, { email: "guest@example.com", role: "MEMBER" });
  await owner.send("delete", path, { name: "Shared" });

  const everything = [
    ["get", `${path}/members`],
    ["get", `${path}/invitations`],
    ["patch", path],
    ["delete", path],
  ] as const;
  for (const who of [owner, admin]) {
    expect(await listed(who, id)).toBe(false);
    for (const [method, address] of everything) {
      const response = await who.send(method, address, method === "get" ? undefined : { name: "Shared" });
      expect([method, address, response.body.error?.code]).toEqual([method, address, "not_a_member"]);
    }
  }
  const accept = () => guest.send("post", `/v1/me/invitations/${invitation.id}/accept`);
  expect((await guest.send("get", "/v1/me/invitations")).body).toEqual([]);
  expect((await accept()).status).toBe(404);

  await app.get(DataSource).query("UPDATE workspaces SET deleted_at = NULL WHERE id = $1", [id]);
  expect(await listed(admin, id)).toBe(true);
  expect((await accept()).status).toBe(200);
});

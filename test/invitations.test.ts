import type { INestApplication } from "@nestjs/common";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { startApp } from "./support/app.js";
import { person, workspaceWith, type Person } from "./support/workspace.js";

let app: INestApplication;
let owner: Person;
let admin: Person;
let member: Person;
let stranger: Person;
beforeAll(async () => {
  app = await startApp();
  owner = await person(app, "owner");
  admin = await person(app, "admin");
  member = await person(app, "member");
  stranger = await person(app, "stranger");
});
afterAll(() => app?.close());
afterEach(() => void vi.useRealTimers());

const team = () => workspaceWith(app, [[owner, "OWNER"], [admin, "ADMIN"], [member, "MEMBER"]]);
const invite = (who: Person, path: string, email = "new@example.com", role = "MEMBER") =>
  who.send("post", `${path}/invitations`, { email, role });

test("an invited person is on the list of invitations, and not among the members", async () => {
  const { path } = await team();
  const sent = await invite(member, path, " New@Example.com ");
  expect([sent.status, sent.body]).toEqual([
    201,
    {
      id: expect.any(String),
      email: "new@example.com",
      role: "MEMBER",
      invitedBy: { id: member.userId, email: "member@example.com", name: "Ada" },
      expiresAt: expect.any(String),
    },
  ]);
  expect((await admin.send("get", `${path}/invitations`)).body).toEqual([sent.body]);
  expect((await owner.send("get", `${path}/members`)).body).toHaveLength(3);
});

test("nobody invites to a role higher than their own, and only owners and admins see the list", async () => {
  const { path } = await team();
  expect((await invite(member, path, "a@example.com", "ADMIN")).status).toBe(403);
  expect((await invite(admin, path, "a@example.com", "OWNER")).status).toBe(403);
  expect((await invite(owner, path, "a@example.com", "OWNER")).status).toBe(201);
  expect((await invite(stranger, path)).body.error.code).toBe("not_a_member");
  expect((await member.send("get", `${path}/invitations`)).body.error.code).toBe("not_allowed");
});

test("members and people already invited cannot be invited, not even twice at once", async () => {
  const { path } = await team();
  expect((await invite(owner, path, "MEMBER@example.com")).body.error.code).toBe("conflict");
  const answers = await Promise.all([invite(owner, path), invite(admin, path), invite(member, path)]);
  expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409, 409]);
});

test("an invitation ends after 7 days, and the person can then be invited again", async () => {
  const { path } = await team();
  await invite(owner, path);
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 7 * 24 * 60 * 60 * 1000 + 1000 });
  await owner.send("post", "/v1/auth/refresh");
  expect((await owner.send("get", `${path}/invitations`)).body).toEqual([]);
  expect((await invite(owner, path)).status).toBe(201);
});

test("the inviter, owners and admins can withdraw it, others cannot", async () => {
  const { path } = await team();
  const withdraw = async (who: Person, id: string) => (await who.send("delete", `${path}/invitations/${id}`)).status;
  const byMember = (await invite(member, path, "a@example.com")).body.id;
  const byOwner = (await invite(owner, path, "b@example.com")).body.id;
  expect(await withdraw(stranger, byMember)).toBe(403);
  expect(await withdraw(member, byOwner)).toBe(403);
  expect(await withdraw(member, byMember)).toBe(204);
  expect(await withdraw(admin, byOwner)).toBe(204);
  expect(await withdraw(admin, byOwner)).toBe(404);
});

test("removing someone also ends the invitations they sent; leaving does not", async () => {
  const { path, idOf } = await team();
  await invite(member, path, "a@example.com");
  await invite(admin, path, "b@example.com");
  await owner.send("delete", `${path}/members/${await idOf(member)}`);
  await admin.send("delete", `${path}/members/${await idOf(admin)}`);
  const left = (await owner.send("get", `${path}/invitations`)).body;
  expect(left.map((one: { email: string }) => one.email)).toEqual(["b@example.com"]);
});

test("refuses something that is not an email, and an unknown role", async () => {
  const { path } = await team();
  expect((await invite(owner, path, "nobody")).status).toBe(400);
  expect((await invite(owner, path, "a@example.com", "GUEST")).status).toBe(400);
});

import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, expect, test } from "vitest";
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

const team = () => workspaceWith(app, [[owner, "OWNER"], [admin, "ADMIN"], [member, "MEMBER"]]);

test("members see everyone in the workspace, strangers see nothing", async () => {
  const { path } = await team();
  const { body } = await member.send("get", `${path}/members`);
  expect(body.map((one: { role: string }) => one.role)).toEqual(["OWNER", "ADMIN", "MEMBER"]);
  expect(body[0]).toEqual({
    id: expect.any(String),
    user: { id: owner.userId, email: "owner@example.com", name: "Ada" },
    role: "OWNER",
    joinedAt: expect.any(String),
  });
  expect((await stranger.send("get", `${path}/members`)).body.error.code).toBe("not_a_member");
});

test("who can give which role to whom", async () => {
  const cases: [Person, Person, string, number][] = [
    [owner, member, "OWNER", 200],
    [owner, admin, "MEMBER", 200],
    [admin, member, "ADMIN", 200],
    [admin, member, "OWNER", 403],
    [admin, owner, "MEMBER", 403],
    [member, member, "ADMIN", 403],
    [stranger, member, "ADMIN", 403],
    [owner, member, "GUEST", 400],
  ];
  for (const [caller, target, role, status] of cases) {
    const { path, idOf } = await team();
    const response = await caller.send("patch", `${path}/members/${await idOf(target)}`, { role });
    expect([role, response.status]).toEqual([role, status]);
    if (status === 200) expect(response.body.role).toBe(role);
  }
});

test("a new role counts at once, without signing in again", async () => {
  const { path, idOf } = await team();
  await owner.send("patch", `${path}/members/${await idOf(admin)}`, { role: "MEMBER" });
  expect((await admin.send("patch", path, { name: "X" })).status).toBe(403);
});

test("the last owner keeps the role, even when two step down at the same moment", async () => {
  const alone = await team();
  const refused = await owner.send("patch", `${alone.path}/members/${await alone.idOf(owner)}`, { role: "ADMIN" });
  expect([refused.status, refused.body.error.code]).toEqual([409, "conflict"]);

  for (let i = 0; i < 5; i++) {
    const { path, idOf } = await workspaceWith(app, [[owner, "OWNER"], [admin, "OWNER"]]);
    const [one, two] = [await idOf(owner), await idOf(admin)];
    const answers = await Promise.all([
      owner.send("patch", `${path}/members/${one}`, { role: "MEMBER" }),
      admin.send("patch", `${path}/members/${two}`, { role: "MEMBER" }),
    ]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
  }
});

test("a member of another workspace is not found", async () => {
  const [mine, other] = [await team(), await team()];
  for (const id of [await other.idOf(member), "nonsense"]) {
    expect((await owner.send("patch", `${mine.path}/members/${id}`, { role: "ADMIN" })).status).toBe(404);
  }
});

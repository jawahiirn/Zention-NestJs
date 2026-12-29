import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startApp } from "./support/app.js";
import { person, workspaceWith, type Person } from "./support/workspace.js";

let app: INestApplication;
let owner: Person;
let admin: Person;
let member: Person;
let other: Person;
beforeAll(async () => {
  app = await startApp();
  owner = await person(app, "owner");
  admin = await person(app, "admin");
  member = await person(app, "member");
  other = await person(app, "other");
});
afterAll(() => app?.close());

const team = () => workspaceWith(app, [[owner, "OWNER"], [admin, "ADMIN"], [member, "MEMBER"], [other, "MEMBER"]]);

test("who can remove whom, and everyone may leave", async () => {
  const cases: [string, Person, Person, number][] = [
    ["owner removes admin", owner, admin, 204],
    ["admin removes member", admin, member, 204],
    ["admin removes owner", admin, owner, 403],
    ["member removes another member", member, other, 403],
    ["member leaves", member, member, 204],
    ["admin leaves", admin, admin, 204],
    ["the only owner leaves", owner, owner, 409],
  ];
  for (const [what, caller, target, status] of cases) {
    const { path, idOf } = await team();
    const response = await caller.send("delete", `${path}/members/${await idOf(target)}`);
    expect([what, response.status]).toEqual([what, status]);
    const now = await target.send("get", `${path}/members`);
    expect([what, now.body.error?.code]).toEqual([what, status === 204 ? "not_a_member" : undefined]);
  }
});

test("a removed person no longer has the workspace in their list", async () => {
  const { id, path, idOf } = await team();
  const has = async () =>
    (await member.send("get", "/v1/me")).body.workspaces.some((one: { workspace: { id: string } }) => one.workspace.id === id);
  expect(await has()).toBe(true);
  await owner.send("delete", `${path}/members/${await idOf(member)}`);
  expect(await has()).toBe(false);
});

test("two owners leaving at the same moment leave one behind", async () => {
  for (let i = 0; i < 5; i++) {
    const { path, idOf } = await workspaceWith(app, [[owner, "OWNER"], [admin, "OWNER"]]);
    const [one, two] = [await idOf(owner), await idOf(admin)];
    const answers = await Promise.all([
      owner.send("delete", `${path}/members/${one}`),
      admin.send("delete", `${path}/members/${two}`),
    ]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([204, 409]);
  }
});

test("removing someone who is already gone, or a member of another workspace, is not found", async () => {
  const [mine, elsewhere] = [await team(), await team()];
  const gone = `${mine.path}/members/${await mine.idOf(member)}`;
  await owner.send("delete", gone);
  expect((await owner.send("delete", gone)).status).toBe(404);
  expect((await owner.send("delete", `${mine.path}/members/${await elsewhere.idOf(member)}`)).status).toBe(404);
  expect((await member.send("get", `${elsewhere.path}/members`)).status).toBe(200);
});

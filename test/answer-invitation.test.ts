import type { INestApplication } from "@nestjs/common";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { startApp } from "./support/app.js";
import { Browser } from "./support/browser.js";
import { person, workspaceWith, type Person } from "./support/workspace.js";

let app: INestApplication;
let owner: Person;
let guest: Person;
let stranger: Person;
beforeAll(async () => {
  app = await startApp();
  owner = await person(app, "owner");
  guest = await person(app, "guest");
  stranger = await person(app, "stranger");
});
afterAll(() => app?.close());
afterEach(() => void vi.useRealTimers());

async function invited(role = "MEMBER") {
  const { id, path } = await workspaceWith(app, [[owner, "OWNER"]]);
  const { body } = await owner.send("post", `${path}/invitations`, { email: "guest@example.com", role });
  const answer = (who: Browser, what: "accept" | "decline") => who.send("post", `/v1/me/invitations/${body.id}/${what}`);
  return { workspaceId: id, path, id: body.id as string, answer };
}
const inbox = async (who: Browser) => (await who.send("get", "/v1/me/invitations")).body;

test("the invited person sees it, accepts it, and is then a member with that role", async () => {
  const { workspaceId, path, id, answer } = await invited("ADMIN");
  const workspace = { id: workspaceId, name: "Shared", icon: null, iconColor: null };
  expect(await inbox(guest)).toEqual([expect.objectContaining({ id, role: "ADMIN", workspace })]);
  expect((await guest.send("get", `${path}/members`)).body.error.code).toBe("not_a_member");

  const accepted = await answer(guest, "accept");
  expect([accepted.status, accepted.body]).toEqual([200, { workspace, role: "ADMIN" }]);
  expect((await guest.send("get", `${path}/members`)).body).toHaveLength(2);
  expect(await inbox(guest)).toEqual([]);
  expect((await answer(guest, "accept")).status).toBe(404);
});

test("nobody else can see, accept or decline it, not even whoever sent it", async () => {
  const { path, id, answer } = await invited();
  for (const who of [stranger, owner]) {
    expect((await inbox(who)).map((one: { id: string }) => one.id)).not.toContain(id);
    expect((await answer(who, "accept")).status).toBe(404);
    expect((await answer(who, "decline")).status).toBe(404);
  }
  expect((await owner.send("get", `${path}/invitations`)).body).toHaveLength(1);
});

test("declining ends it, and the person can be invited again", async () => {
  const { path, answer } = await invited();
  expect((await answer(guest, "decline")).status).toBe(204);
  expect((await answer(guest, "accept")).status).toBe(404);
  const again = await owner.send("post", `${path}/invitations`, { email: "guest@example.com", role: "MEMBER" });
  expect(again.status).toBe(201);
});

test("an ended or withdrawn invitation cannot be accepted", async () => {
  const withdrawn = await invited();
  await owner.send("delete", `${withdrawn.path}/invitations/${withdrawn.id}`);
  expect((await withdrawn.answer(guest, "accept")).status).toBe(404);

  const ended = await invited();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 8 * 24 * 60 * 60 * 1000 });
  await guest.send("post", "/v1/auth/refresh");
  expect((await ended.answer(guest, "accept")).status).toBe(404);
});

test("accepting and withdrawing at the same moment: exactly one of them happens", async () => {
  for (let i = 0; i < 8; i++) {
    const { path, id, answer } = await invited();
    const [accept, withdraw] = await Promise.all([
      answer(guest, "accept"),
      owner.send("delete", `${path}/invitations/${id}`),
    ]);
    const isMember = (await guest.send("get", `${path}/members`)).status === 200;
    expect([accept.status, withdraw.status, isMember]).toEqual(isMember ? [200, 404, true] : [404, 204, false]);
  }
});

test("a capital letter in the person's own address does not matter", async () => {
  const { answer } = await invited();
  const shouting = new Browser(app);
  await shouting.signIn("guest", "Guest@Example.com");
  expect((await answer(shouting, "accept")).status).toBe(200);
});

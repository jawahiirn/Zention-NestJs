import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startApp } from "./support/app.js";
import { Browser } from "./support/browser.js";

const ANDROID = "Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile Safari/537.36";

let app: INestApplication;
beforeAll(async () => void (app = await startApp()));
afterAll(() => app?.close());

async function signedIn(person: string, userAgent?: string) {
  const browser = new Browser(app, userAgent);
  await browser.signIn(person);
  return browser;
}
const sessionsOf = async (browser: Browser) => (await browser.send("get", "/v1/me/sessions")).body.sessions;
const renewStatus = async (browser: Browser) => (await browser.send("post", "/v1/auth/refresh")).status;

test("lists the person's own devices, and says which one is asking", async () => {
  const laptop = await signedIn("list");
  await signedIn("list", ANDROID);
  await signedIn("someone-else");
  const time = expect.stringMatching(/^\d{4}-.*Z$/);
  expect(await sessionsOf(laptop)).toEqual([
    { id: expect.any(String), device: "Chrome on Android", createdAt: time, lastUsedAt: time, current: false },
    { id: expect.any(String), device: "Chrome on Windows", createdAt: time, lastUsedAt: time, current: true },
  ]);
});

test("signing in again on one device replaces its session, and leaves the others alone", async () => {
  const [laptop, phone] = [await signedIn("again"), await signedIn("again", ANDROID)];
  const before = await sessionsOf(laptop);
  await laptop.signIn("again");
  const after = await sessionsOf(laptop);
  expect(after.map((session: { device: string }) => session.device)).toEqual(["Chrome on Windows", "Chrome on Android"]);
  expect(after[0].id).not.toBe(before.find((session: { current: boolean }) => session.current).id);
  expect(await renewStatus(phone)).toBe(204);

  await laptop.signIn("another-person");
  expect(await sessionsOf(phone)).toHaveLength(1);
});

test("a refused sign-in keeps the session this device has", async () => {
  const laptop = await signedIn("refused");
  expect((await laptop.send("post", "/v1/auth/google", { idToken: "nonsense" })).status).toBe(401);
  expect(await renewStatus(laptop)).toBe(204);
});

test("ends one other device, which then cannot renew or end others", async () => {
  const [laptop, phone] = [await signedIn("end"), await signedIn("end", ANDROID)];
  const other = (await sessionsOf(laptop)).find((session: { current: boolean }) => !session.current);
  expect((await laptop.send("delete", `/v1/me/sessions/${other.id}`)).status).toBe(204);
  expect((await phone.send("delete", "/v1/me/sessions")).body.error.code).toBe("signed_out");
  expect(await renewStatus(phone)).toBe(401);
  expect(await renewStatus(laptop)).toBe(204);
});

test("ending the device in use signs it out", async () => {
  const laptop = await signedIn("self");
  const [own] = await sessionsOf(laptop);
  expect((await laptop.send("delete", `/v1/me/sessions/${own.id}`)).status).toBe(204);
  expect(laptop.cookies.size).toBe(0);
});

test("ends all the others and keeps this one", async () => {
  const [laptop, phone, tablet] = [await signedIn("all"), await signedIn("all"), await signedIn("all")];
  expect((await laptop.send("delete", "/v1/me/sessions")).status).toBe(204);
  expect(await sessionsOf(laptop)).toHaveLength(1);
  expect([await renewStatus(phone), await renewStatus(tablet), await renewStatus(laptop)]).toEqual([401, 401, 204]);
});

test("nobody can see or end another person's session", async () => {
  const [ada, eve] = [await signedIn("ada"), await signedIn("eve")];
  const [target] = await sessionsOf(ada);
  for (const id of [target.id, "nonsense"]) {
    const response = await eve.send("delete", `/v1/me/sessions/${id}`);
    expect([response.status, response.body.error.code]).toEqual([404, "not_found"]);
  }
  await eve.send("delete", "/v1/me/sessions");
  expect(await renewStatus(ada)).toBe(204);
});

test("needs a sign-in", async () => {
  expect((await new Browser(app).send("get", "/v1/me/sessions")).status).toBe(401);
});

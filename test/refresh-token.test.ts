import type { INestApplication } from "@nestjs/common";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { startApp } from "./support/app.js";
import { Browser } from "./support/browser.js";

const DAY = 24 * 60 * 60 * 1000;

let app: INestApplication;
beforeAll(async () => void (app = await startApp()));
afterAll(() => app?.close());
afterEach(() => void vi.useRealTimers());

const later = (ms: number) => vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });
const renew = (browser: Browser) => browser.send("post", "/v1/auth/refresh");
const meStatus = async (browser: Browser) => (await browser.send("get", "/v1/me")).status;

async function signedIn() {
  const browser = new Browser(app);
  await browser.signIn();
  return browser;
}

test("renewing replaces both tokens and answers without a body", async () => {
  const browser = await signedIn();
  const before = new Map(browser.cookies);
  later(11 * 60 * 1000);
  expect(await meStatus(browser)).toBe(401);
  const response = await renew(browser);
  expect([response.status, response.text]).toEqual([204, ""]);
  for (const [name, value] of before) expect(browser.cookies.get(name)).not.toBe(value);
  expect(await meStatus(browser)).toBe(200);
});

test("a lost answer signs nobody out: the old token works until the new one is used", async () => {
  const browser = await signedIn();
  const old = browser.cookies.get("zention_refresh")!;
  await renew(browser);
  const lost = browser.cookies.get("zention_refresh");
  browser.cookies.set("zention_refresh", old);
  expect((await renew(browser)).status).toBe(204);
  expect(browser.cookies.get("zention_refresh")).toBe(lost);
  expect((await renew(browser)).status).toBe(204);
});

test("renewing many times at the same moment leaves the device signed in", async () => {
  const browser = await signedIn();
  const answers = await Promise.all(Array.from({ length: 8 }, () => renew(browser)));
  expect(answers.map((answer) => answer.status)).toEqual(Array(8).fill(204));
  expect((await renew(browser)).status).toBe(204);
});

test("devices are independent of each other", async () => {
  const [laptop, phone] = [await signedIn(), await signedIn()];
  for (let i = 0; i < 3; i++) expect((await renew(laptop)).status).toBe(204);
  expect((await renew(phone)).status).toBe(204);
});

test("a device stays signed in for 90 days after its last use, and no longer", async () => {
  const browser = await signedIn();
  later(80 * DAY);
  expect((await renew(browser)).status).toBe(204);
  later(80 * DAY);
  expect((await renew(browser)).status).toBe(204);
  later(91 * DAY);
  expect((await renew(browser)).body.error.code).toBe("signed_out");
});

test("an old token that comes back ends that session, and only that one", async () => {
  const [laptop, phone] = [await signedIn(), await signedIn()];
  const thief = new Browser(app);
  thief.cookies.set("zention_refresh", laptop.cookies.get("zention_refresh")!);
  await renew(laptop);
  await renew(laptop);
  expect((await renew(thief)).body.error.code).toBe("signed_out");
  expect((await renew(laptop)).body.error.code).toBe("signed_out");
  expect((await renew(phone)).status).toBe(204);
});

test("a thief who renews first is found out when the owner returns", async () => {
  const laptop = await signedIn();
  const thief = new Browser(app);
  thief.cookies.set("zention_refresh", laptop.cookies.get("zention_refresh")!);
  await renew(thief);
  await renew(thief);
  expect((await renew(laptop)).status).toBe(401);
  expect((await renew(thief)).status).toBe(401);
});

test("no token, or one that was never given out, is signed out", async () => {
  const browser = new Browser(app);
  for (const token of ["", "nonsense", "00000000-0000-4000-8000-000000000000.abc"]) {
    browser.cookies.set("zention_refresh", token);
    const response = await renew(browser);
    expect([response.status, response.body.error.code]).toEqual([401, "signed_out"]);
  }
});

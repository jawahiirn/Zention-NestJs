import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startApp } from "./support/app.js";
import { Browser } from "./support/browser.js";

let app: INestApplication;
beforeAll(async () => void (app = await startApp()));
afterAll(() => app?.close());

test("ten sign-ins a minute from one address, then a wait", async () => {
  const browser = new Browser(app);
  for (let i = 0; i < 10; i++) expect((await browser.signIn()).status).toBe(200);
  const refused = await browser.signIn();
  expect([refused.status, refused.body.error.code]).toEqual([429, "too_many_requests"]);
  expect(Number(refused.headers["retry-after"])).toBeGreaterThan(0);
  expect(Number(refused.headers["retry-after"])).toBeLessThanOrEqual(60);

  // People already signed in are not held up, and neither is another address.
  expect((await browser.send("post", "/v1/auth/refresh")).status).toBe(204);
  expect((await new Browser(app).signIn()).status).toBe(200);
});

test("making up an address does not help", async () => {
  const browser = new Browser(app);
  const real = browser.address;
  for (let i = 0; i < 10; i++) await browser.signIn();
  browser.address = `203.0.113.7, ${real}`;
  expect((await browser.signIn()).status).toBe(429);
});

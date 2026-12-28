import type { INestApplication } from "@nestjs/common";
import { decodeJwt, SignJWT } from "jose";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { startApp } from "./support/app.js";
import { Browser } from "./support/browser.js";

let app: INestApplication;
beforeAll(async () => void (app = await startApp()));
afterAll(() => app?.close());
afterEach(() => void vi.useRealTimers());

test("GET /v1/me tells who is signed in", async () => {
  const browser = new Browser(app);
  const { body } = await browser.signIn();
  expect((await browser.send("get", "/v1/me")).body).toEqual({ user: body.user, workspaces: [] });
});

test("after 10 minutes the device is told to renew, not to sign in", async () => {
  const browser = new Browser(app);
  await browser.signIn();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 11 * 60 * 1000 });
  const response = await browser.send("get", "/v1/me");
  expect([response.status, response.body.error.code]).toEqual([401, "token_expired"]);
});

test("no token, or one signed by someone else, is signed out", async () => {
  const browser = new Browser(app);
  expect((await browser.send("get", "/v1/me")).body.error.code).toBe("signed_out");
  await browser.signIn();
  const claims = decodeJwt(browser.cookies.get("zention_access")!);
  const forged = new SignJWT(claims).setProtectedHeader({ alg: "HS256" }).sign(Buffer.alloc(32, 1));
  browser.cookies.set("zention_access", await forged);
  expect((await browser.send("get", "/v1/me")).body.error.code).toBe("signed_out");
});

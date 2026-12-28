import type { INestApplication } from "@nestjs/common";
import { decodeJwt } from "jose";
import { afterAll, beforeAll, expect, test } from "vitest";
import { deviceName } from "../src/auth/device-name.js";
import { startApp } from "./support/app.js";
import { Browser, setCookies } from "./support/browser.js";

let app: INestApplication;
beforeAll(async () => void (app = await startApp()));
afterAll(() => app?.close());

test("signing in sets both cookies, out of reach of page scripts, and shows them nowhere else", async () => {
  const browser = new Browser(app);
  const response = await browser.signIn();
  const [access, refresh] = setCookies(response);
  expect(access).toMatch(/^zention_access=.*Path=\/api;/);
  expect(refresh).toMatch(/^zention_refresh=.*Path=\/api\/v1\/auth;/);
  for (const cookie of [access, refresh]) expect(cookie).toMatch(/HttpOnly; Secure; SameSite=Lax/);
  for (const token of browser.cookies.values()) expect(response.text).not.toContain(token);
});

test("the token holds only the person, the session and its end, 10 minutes away", async () => {
  const browser = new Browser(app);
  const { body } = await browser.signIn();
  const claims = decodeJwt(browser.cookies.get("zention_access")!);
  expect(claims).toEqual({ sub: body.user.id, sid: expect.any(String), exp: expect.any(Number) });
  expect(claims.exp! - Date.now() / 1000).toBeGreaterThan(595);
  expect(claims.exp! - Date.now() / 1000).toBeLessThan(605);
});

test("devices get names people recognise", () => {
  expect(deviceName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36")).toBe("Chrome on Windows");
  expect(deviceName("Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36 Edg/140.0")).toBe("Edge on Windows");
  expect(deviceName("Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile Safari/537.36")).toBe("Chrome on Android");
  expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604.1")).toBe("Safari on iPhone");
  expect(deviceName()).toBe("Unknown device");
});

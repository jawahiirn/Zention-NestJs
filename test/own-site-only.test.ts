import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, expect, test } from "vitest";
import { loadConfig } from "../src/config.js";
import { APP_ORIGIN, startApp } from "./support/app.js";
import { Browser } from "./support/browser.js";

let app: INestApplication;
beforeAll(async () => void (app = await startApp()));
afterAll(() => app?.close());

test("another site cannot change anything with someone's cookies", async () => {
  const own = new Browser(app);
  await own.signIn();
  for (const origin of ["https://evil.example", `${APP_ORIGIN}.evil.example`, "null", ""]) {
    const other = new Browser(app, undefined, origin);
    for (const [name, value] of own.cookies) other.cookies.set(name, value);
    for (const [method, path] of [
      ["post", "/v1/auth/google"],
      ["post", "/v1/auth/refresh"],
      ["post", "/v1/auth/sign-out"],
      ["delete", "/v1/me/sessions"],
    ] as const) {
      const response = await other.send(method, path);
      expect([path, response.status, response.body.error?.code]).toEqual([path, 403, "not_allowed"]);
    }
  }
  expect((await own.send("post", "/v1/auth/refresh")).status).toBe(204);
});

test("reading needs no origin, since browsers do not send one", async () => {
  const browser = new Browser(app);
  await browser.signIn();
  const reader = new Browser(app, undefined, "");
  for (const [name, value] of browser.cookies) reader.cookies.set(name, value);
  expect((await reader.send("get", "/v1/me")).status).toBe(200);
});

test("the settings refuse an address that would never match", () => {
  const env = { DATABASE_URL: "x", GOOGLE_CLIENT_ID: "x", AUTH_SECRET: "x".repeat(32) };
  expect(() => loadConfig({ ...env, APP_ORIGIN: "https://zention.test/" })).toThrow("APP_ORIGIN");
  expect(loadConfig({ ...env, APP_ORIGIN }).appOrigin).toBe(APP_ORIGIN);
});

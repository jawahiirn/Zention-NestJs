import type { INestApplication } from "@nestjs/common";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { startApp } from "./support/app.js";
import { Browser, setCookies } from "./support/browser.js";

let app: INestApplication;
beforeAll(async () => void (app = await startApp()));
afterAll(() => app?.close());

async function signedIn() {
  const browser = new Browser(app);
  await browser.signIn();
  return browser;
}

test("signing out ends this session, removes both cookies, and leaves other devices alone", async () => {
  const [laptop, phone] = [await signedIn(), await signedIn()];
  const refresh = laptop.cookies.get("zention_refresh")!;
  const response = await laptop.send("post", "/v1/auth/sign-out");
  expect(response.status).toBe(204);
  expect(setCookies(response).map((cookie) => cookie.replace(/;.*Path=/, " ").split(";")[0])).toEqual([
    "zention_access= /api",
    "zention_refresh= /api/v1/auth",
  ]);
  expect(laptop.cookies.size).toBe(0);

  laptop.cookies.set("zention_refresh", refresh);
  expect((await laptop.send("post", "/v1/auth/refresh")).status).toBe(401);
  expect((await phone.send("post", "/v1/auth/refresh")).status).toBe(204);
});

test("signing out without being signed in is fine", async () => {
  expect((await new Browser(app).send("post", "/v1/auth/sign-out")).status).toBe(204);
});

test("a refused renewal removes the cookies, but a crash does not", async () => {
  const browser = await signedIn();
  const crash = vi.spyOn(app.get(DataSource).manager, "transaction").mockRejectedValueOnce(new Error("no database"));
  expect((await browser.send("post", "/v1/auth/refresh")).status).toBe(500);
  expect(browser.cookies.size).toBe(2);
  crash.mockRestore();
  await app.get(DataSource).query("DELETE FROM sessions");
  expect((await browser.send("post", "/v1/auth/refresh")).status).toBe(401);
  expect(browser.cookies.size).toBe(0);
});

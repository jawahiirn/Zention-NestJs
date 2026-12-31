import type { INestApplication } from "@nestjs/common";
import { DataSource } from "typeorm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { Session } from "../src/auth/session.entity.js";
import { SocketTickets } from "../src/auth/socket-tickets.js";
import { startApp } from "./support/app.js";
import { Browser } from "./support/browser.js";
import { person } from "./support/workspace.js";

let app: INestApplication;
beforeAll(async () => void (app = await startApp()));
afterAll(() => app?.close());

test("a signed-in device gets a ticket that says who it is, for five minutes", async () => {
  const ada = await person(app, "ada");
  const { status, body } = await ada.send("post", "/v1/auth/socket-ticket");
  expect(status).toBe(200);
  expect(Date.parse(body.expiresAt) - Date.now()).toBeGreaterThan(4 * 60_000);
  expect(Date.parse(body.expiresAt) - Date.now()).toBeLessThanOrEqual(5 * 60_000);
  const caller = await app.get(SocketTickets).read(body.ticket);
  expect(caller.userId).toBe(ada.userId);
  await expect(app.get(SocketTickets).read(ada.cookies.get("zention_access")!)).rejects.toThrow();
});

test("nobody signed out gets one, nor a device whose session ended", async () => {
  expect((await new Browser(app).send("post", "/v1/auth/socket-ticket")).body.error.code).toBe("signed_out");
  const bob = await person(app, "bob");
  await app.get(DataSource).getRepository(Session).delete({ userId: bob.userId });
  expect((await bob.send("post", "/v1/auth/socket-ticket")).body.error.code).toBe("signed_out");
});

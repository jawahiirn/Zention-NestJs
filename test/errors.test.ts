import { Controller, Get, Logger, Module, Post, type INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import request from "supertest";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { ApiError } from "../src/http/api-error.js";
import { configureApp } from "../src/http/configure-app.js";

@Controller()
class Failing {
  @Get("ours")
  ours() {
    throw new ApiError("not_a_member", "You are not a member of this workspace.");
  }
  @Get("crash")
  crash() {
    throw new Error("secret detail");
  }
  @Post("body")
  body() {}
}

@Module({ controllers: [Failing] })
class FailingModule {}

let app: INestApplication;
beforeAll(async () => {
  const failing = await NestFactory.create<NestExpressApplication>(FailingModule, { logger: false });
  configureApp(failing);
  app = await failing.init();
});
afterAll(() => app?.close());

const http = () => request(app.getHttpServer());

test("our own errors have the shape of the contract", async () => {
  const response = await http().get("/ours").expect(403);
  expect(response.body).toEqual({
    error: { code: "not_a_member", message: "You are not a member of this workspace." },
  });
});

test("an unknown address, an unreadable body and a too large one have it too", async () => {
  const unknown = await http().get("/nothing").expect(404);
  expect(unknown.body.error.code).toBe("not_found");
  const json = (body: string) => http().post("/body").set("Content-Type", "application/json").send(body);
  expect((await json("{").expect(400)).body.error.code).toBe("invalid_request");
  expect((await json(`"${"x".repeat(2_000_000)}"`).expect(413)).body.error.code).toBe("too_large");
});

test("a crash is logged but not explained to the device", async () => {
  const log = vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
  const response = await http().get("/crash").expect(500);
  expect(response.text).not.toContain("secret detail");
  expect(response.body.error.code).toBe("server_error");
  expect(log.mock.calls[0]?.[0]).toContain("secret detail");
});

test("every answer has the time and may not be cached, errors too", async () => {
  for (const response of [await http().get("/ours"), await http().post("/body").type("json").send("{")]) {
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(Math.abs(Number(response.headers["x-server-time"]) - Date.now())).toBeLessThan(5000);
    expect(response.headers).not.toHaveProperty("x-powered-by");
  }
});

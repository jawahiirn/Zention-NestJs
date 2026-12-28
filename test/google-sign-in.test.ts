import type { INestApplication } from "@nestjs/common";
import { generateKeyPair } from "jose";
import request from "supertest";
import { afterAll, beforeAll, expect, test } from "vitest";
import { APP_ORIGIN, randomAddress, startApp } from "./support/app.js";
import { googleToken } from "./support/google.js";

let app: INestApplication;
beforeAll(async () => void (app = await startApp()));
afterAll(() => app?.close());

const signIn = (idToken: unknown) => 
  request(app.getHttpServer())
    .post("/v1/auth/google")
    .set("Origin", APP_ORIGIN)
    .set("X-Forwarded-For", randomAddress())
    .send({ idToken });

test("the first sign-in creates the account, the next one finds it", async () => {
  const first = await signIn(await googleToken()).expect(200);
  expect(first.body).toEqual({ user: { id: expect.any(String), email: "ada@example.com", name: "Ada" } });
  const again = await signIn(await googleToken({ email: "ada@new.example", name: "Ada L" })).expect(200);
  expect(again.body.user).toEqual({ id: first.body.user.id, email: "ada@new.example", name: "Ada L" });
});

test("the same email on another Google account is another person", async () => {
  const one = await signIn(await googleToken({ sub: "one", email: "shared@example.com" }));
  const two = await signIn(await googleToken({ sub: "two", email: "shared@example.com" }));
  expect(two.body.user.id).not.toBe(one.body.user.id);
});

test("first sign-ins at the same moment create one account", async () => {
  const token = await googleToken({ sub: "eager" });
  const answers = await Promise.all(Array.from({ length: 8 }, () => signIn(token).expect(200)));
  expect(new Set(answers.map((answer) => answer.body.user.id)).size).toBe(1);
});

test("refuses tokens not made by Google for Zention, or no longer valid", async () => {
  const stranger = await generateKeyPair("RS256");
  const bad = [
    await googleToken({ aud: "another-app" }),
    await googleToken({ iss: "https://evil.example" }),
    await googleToken({ exp: Math.floor(Date.now() / 1000) - 10 }),
    await googleToken({}, stranger.privateKey),
    "not a token",
  ];
  for (const token of bad) expect((await signIn(token).expect(401)).body.error.code).toBe("signed_out");
});

test("refuses an email Google has not confirmed, and a request without a token", async () => {
  const unconfirmed = await signIn(await googleToken({ email_verified: false })).expect(403);
  expect(unconfirmed.body.error.code).toBe("not_allowed");
  expect((await signIn(undefined).expect(400)).body.error.code).toBe("invalid_request");
});

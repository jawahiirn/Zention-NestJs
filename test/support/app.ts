import { randomUUID } from "node:crypto";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test, type TestingModuleBuilder } from "@nestjs/testing";
import pg from "pg";
import { inject } from "vitest";
import { GOOGLE_KEYS } from "../../src/auth/google.js";
import { AppModule } from "../../src/app.module.js";
import { CONFIG, type Config } from "../../src/config.js";
import { configureApp } from "../../src/http/configure-app.js";
import { testGoogleKeys } from "./google.js";

export const APP_ORIGIN = "https://zention.test";

/** A made-up network address, so that tests do not use up each other's sign-in attempts. */
export const randomAddress = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join(".")}`;

/** The whole app on an empty database of its own. `change` can replace parts of it. */
export async function startApp(change = (module: TestingModuleBuilder) => module): Promise<NestExpressApplication> {
  const server = inject("postgresUrl");
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  const client = new pg.Client(`${server}/postgres`);
  await client.connect();
  await client.query(`CREATE DATABASE ${name}`);
  await client.end();

  const config: Config = {
    databaseUrl: `${server}/${name}`,
    googleClientId: "zention-test",
    authSecret: "only-for-tests-only-for-tests-only-for-tests",
    appOrigin: APP_ORIGIN,
    proxies: 1,
  };
  const module = await change(
    Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CONFIG).useValue(config)
      .overrideProvider(GOOGLE_KEYS).useValue(testGoogleKeys),
  ).compile();
  const app = module.createNestApplication<NestExpressApplication>();
  configureApp(app, config.proxies);
  await app.init();
  return app;
}

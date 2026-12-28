import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import pg from "pg";
import { inject } from "vitest";
import { AppModule } from "../../src/app.module.js";
import { CONFIG, type Config } from "../../src/config.js";

/** The whole app on an empty database of its own. */
export async function startApp(): Promise<INestApplication> {
  const server = inject("postgresUrl");
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  const client = new pg.Client(`${server}/postgres`);
  await client.connect();
  await client.query(`CREATE DATABASE ${name}`);
  await client.end();

  const config: Config = { databaseUrl: `${server}/${name}` };
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CONFIG)
    .useValue(config)
    .compile();
  const app = module.createNestApplication();
  await app.init();
  return app;
}

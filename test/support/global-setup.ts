import { mkdtemp } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    postgresUrl: string;
  }
}

/** One real Postgres for the whole run. Each test file makes its own database in it. */
export default async function setup(project: TestProject) {
  const port = await freePort();
  const databaseDir = await mkdtemp(join(tmpdir(), "zention-api-test-"));
  // Like a hosted Postgres. On Windows the default cannot store every character.
  const initdbFlags = ["--encoding=UTF8", "--locale=C"];
  // Without this, Windows leaves a process behind when the database stops.
  const postgresFlags = ["-c", "io_method=sync"];
  const db = new EmbeddedPostgres({ databaseDir, port, persistent: false, onLog: () => {}, initdbFlags, postgresFlags });
  await db.initialise();
  await db.start();
  project.provide("postgresUrl", `postgres://postgres:password@localhost:${port}`);
  return () => db.stop();
}

function freePort() {
  return new Promise<number>((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

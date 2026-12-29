// A Postgres for development. Its data stays in .data/ between runs. Stop it with Ctrl+C.
import { existsSync } from "node:fs";
import EmbeddedPostgres from "embedded-postgres";

const databaseDir = ".data/postgres";
// Like a hosted Postgres. On Windows the default cannot store every character.
const initdbFlags = ["--encoding=UTF8", "--locale=C"];
// Without this, Windows leaves a process behind when the database stops.
const postgresFlags = ["-c", "io_method=sync"];
const db = new EmbeddedPostgres({ databaseDir, port: 5455, persistent: true, onLog: () => {}, initdbFlags, postgresFlags });
if (!existsSync(`${databaseDir}/PG_VERSION`)) {
  console.log("Creating the database. This takes a few seconds, the first time only.");
  await db.initialise();
}
await db.start();
const client = db.getPgClient();
await client.connect();
const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = 'zention'");
if (!rowCount) await client.query("CREATE DATABASE zention");
await client.end();
console.log("Postgres is running on port 5455.");

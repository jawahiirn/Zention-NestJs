// Our own copy of the online database, kept on this computer. Run it with `pnpm backup`.
// It reads the database and changes nothing there. Old copies are never deleted.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const url = process.env.BACKUP_DATABASE_URL;
if (!url) fail("Put BACKUP_DATABASE_URL in the file .env.backup. README.md says where to find it.");

// The connection goes in as settings, so the password is never on a command line or in a message.
const { hostname, port, username, password, pathname, searchParams } = new URL(url);
const env = {
  ...process.env,
  PGHOST: hostname,
  PGPORT: port || "5432",
  PGUSER: decodeURIComponent(username),
  PGPASSWORD: decodeURIComponent(password),
  PGDATABASE: pathname.slice(1),
  PGSSLMODE: searchParams.get("sslmode") ?? (hostname === "localhost" ? "disable" : "require"),
};

const folder = process.env.BACKUP_FOLDER || join(homedir(), "zention-backups");
mkdirSync(folder, { recursive: true });
const file = join(folder, `zention-${new Date().toISOString().replace(/[:.]/g, "-")}.dump`);
// Written under another name first, so a copy that stopped halfway is never taken for a whole one.
const part = `${file}.part`;

run("pg_dump", ["--format=custom", "--no-owner", "--no-privileges", `--file=${part}`]);
run("pg_restore", ["--list", part]);
renameSync(part, file);
console.log(`Saved ${file} (${Math.ceil(statSync(file).size / 1024)} KB).`);

function run(tool: string, args: string[]) {
  const { status, error, stderr } = spawnSync(find(tool), args, { env, encoding: "utf8" });
  if (error) fail(`Could not start ${tool}. Install the PostgreSQL tools, or set PG_BIN to their folder.`);
  if (status !== 0) fail(`${tool} failed:\n${stderr}`);
}

/** In PG_BIN, else the newest PostgreSQL installed on Windows, else wherever the system finds it. */
function find(tool: string) {
  if (process.env.PG_BIN) return join(process.env.PG_BIN, tool);
  const root = join(process.env.ProgramFiles ?? "", "PostgreSQL");
  const newest = existsSync(root) ? readdirSync(root).sort((a, b) => Number(b) - Number(a)).map((v) => join(root, v, "bin", `${tool}.exe`)).find(existsSync) : undefined;
  return newest ?? tool;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

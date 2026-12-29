import type { INestApplication } from "@nestjs/common";
import { DataSource } from "typeorm";
import { Member, type Role } from "../../src/workspaces/member.entity.js";
import { Browser } from "./browser.js";

/** A new person, signed in, with an email of their own. */
export async function person(app: INestApplication, name: string) {
  const browser = new Browser(app);
  const { body } = await browser.signIn(name, `${name}@example.com`);
  return Object.assign(browser, { userId: body.user.id as string });
}
export type Person = Awaited<ReturnType<typeof person>>;

/** A workspace with the given people in it. Answers with its address and everyone's member id. */
export async function workspaceWith(app: INestApplication, people: [Person, Role][]) {
  const [[creator]] = people as [[Person, Role]];
  const { body } = await creator.send("post", "/v1/workspaces", { name: "Shared" });
  const workspaceId = body.workspace.id as string;
  const members = app.get(DataSource).getRepository(Member);
  for (const [{ userId }, role] of people) await members.upsert({ workspaceId, userId, role }, ["workspaceId", "userId"]);
  const idOf = async ({ userId }: Person) => (await members.findOneByOrFail({ workspaceId, userId })).id;
  return { id: workspaceId, path: `/v1/workspaces/${workspaceId}`, idOf };
}

import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import WebSocket from "ws";
import { Doc } from "yjs";
import { TextService } from "../src/text/text.service.js";
import { startApp } from "./support/app.js";
import { Browser } from "./support/browser.js";
import { person, workspaceWith, type Person } from "./support/workspace.js";

let app: NestExpressApplication;
let ada: Person;
let eve: Person;
let address: string;
const opened: (() => void)[] = [];

beforeAll(async () => {
  app = await startApp();
  await app.listen(0);
  address = `ws://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/v1/text`;
  ada = await person(app, "ada");
  eve = await person(app, "eve");
});
afterAll(async () => {
  opened.forEach((close) => close());
  await app?.close();
});

const ticketOf = async (who: Person) => (await who.send("post", "/v1/auth/socket-ticket")).body.ticket as string;

/** A workspace of Ada's with one page, and the name of that page's text. */
async function page() {
  const { id, path } = await workspaceWith(app, [[ada, "OWNER"]]);
  const key = randomUUID();
  const at = "0mjr3k2a1-0000-aaaaaaaa";
  await ada.send("post", `${path}/sync/push`, { ops: [{ opId: "1", collection: "notes.items", key, at, fields: { title: "A" } }] });
  return `${id}/notes.items/${key}`;
}

/** One device with one document open. */
function open(name: string, token: string, url = address) {
  const document = new Doc();
  const socket = new HocuspocusProviderWebsocket({ url, WebSocketPolyfill: WebSocket, maxAttempts: 1 });
  const answers: unknown[] = [];
  const heard: string[] = [];
  let refused = "";
  let closed = false;
  const provider = new HocuspocusProvider({
    name, document, token, websocketProvider: socket,
    onStateless: ({ payload }) => void (payload.startsWith("{") ? answers.push(JSON.parse(payload)) : heard.push(payload)),
    onAuthenticationFailed: ({ reason }) => (refused = reason),
    onClose: () => (closed = true),
  });
  provider.attach();
  const close = () => { provider.destroy(); socket.destroy(); };
  opened.push(close);
  return {
    heard,
    isClosed: () => closed,
    closed: () => vi.waitUntil(() => closed, { timeout: 5000 }),
    close,
    text: () => document.getText("content"),
    refused: () => vi.waitUntil(() => refused, { timeout: 5000 }),
    synced: () => vi.waitFor(() => expect(provider.isSynced && !provider.hasUnsyncedChanges).toBe(true), { timeout: 5000 }),
    store: async () => {
      const id = randomUUID();
      provider.sendStateless(JSON.stringify({ type: "store", id }));
      await vi.waitFor(() => expect(answers).toContainEqual({ type: "stored", id }), { timeout: 5000 });
    },
  };
}

test("text written on one device is stored, and another device reads it", async () => {
  const name = await page();
  const laptop = open(name, await ticketOf(ada));
  await laptop.synced();
  laptop.text().insert(0, "Hello");
  await laptop.store();
  laptop.close();
  const phone = open(name, await ticketOf(ada));
  await phone.synced();
  expect(String(phone.text())).toBe("Hello");
});

test("a deletion is stored too", async () => {
  const name = await page();
  const laptop = open(name, await ticketOf(ada));
  await laptop.synced();
  laptop.text().insert(0, "Hello");
  await laptop.store();
  laptop.text().delete(0, 4);
  await laptop.store();
  laptop.close();
  const phone = open(name, await ticketOf(ada));
  await phone.synced();
  expect(String(phone.text())).toBe("o");
});

test("a document holds at most 5 MB", async () => {
  const name = await page();
  const laptop = open(name, await ticketOf(ada));
  await laptop.synced();
  laptop.text().insert(0, "a".repeat(3 * 2 ** 20));
  await laptop.store();
  laptop.text().insert(0, "b".repeat(3 * 2 ** 20));
  await expect(laptop.store()).rejects.toThrow();
  laptop.close();
  const phone = open(name, await ticketOf(ada));
  await phone.synced();
  expect(phone.text().length).toBe(3 * 2 ** 20);
});

test("listening devices hear when rows change, members only", async () => {
  const [workspace, , key] = (await page()).split("/");
  const phone = open(`${workspace}/_changes`, await ticketOf(ada));
  await phone.synced();
  const push = (at: string) =>
    ada.send("post", `/v1/workspaces/${workspace}/sync/push`, {
      ops: [{ opId: "2", collection: "notes.items", key, at, fields: { title: "B" } }],
    });
  await push("0mjr3k2a1-0001-aaaaaaaa");
  await vi.waitFor(() => expect(phone.heard).toEqual(["changed"]));
  await push("0mjr3k2a1-0001-aaaaaaaa"); // changes nothing
  await push("0mjr3k2a1-0002-aaaaaaaa");
  await vi.waitFor(() => expect(phone.heard).toEqual(["changed", "changed"]));
  expect(await open(`${workspace}/_changes`, await ticketOf(eve)).refused()).toBe("not_a_member");
});

test("open documents close when access ends, and only those", async () => {
  const bob = await person(app, "bob");
  const { id, path, idOf } = await workspaceWith(app, [[ada, "OWNER"], [bob, "MEMBER"]]);
  const changes = `${id}/_changes`;
  const stays = open(changes, await ticketOf(ada));
  const removed = open(changes, await ticketOf(bob));
  await Promise.all([stays.synced(), removed.synced()]);
  await ada.send("delete", `${path}/members/${await idOf(bob)}`);
  await removed.closed();

  const phone = new Browser(app);
  await phone.signIn("ada", "ada@example.com");
  const signedOut = open(changes, await ticketOf(phone as Person));
  await signedOut.synced();
  await phone.send("post", "/v1/auth/sign-out");
  await signedOut.closed();
  expect(stays.isClosed()).toBe(false);

  await ada.send("delete", path, { name: "Shared" });
  await stays.closed();
});

test("text is saved when the server stops", async () => {
  const other = await startApp();
  await other.listen(0);
  const bob = await person(other, "bob");
  const { id, path } = await workspaceWith(other, [[bob, "OWNER"]]);
  const key = randomUUID();
  const op = { opId: "1", collection: "notes.items", key, at: "0mjr3k2a1-0000-aaaaaaaa", fields: {} };
  await bob.send("post", `${path}/sync/push`, { ops: [op] });
  const port = (other.getHttpServer().address() as AddressInfo).port;
  const device = open(`${id}/notes.items/${key}`, await ticketOf(bob), `ws://127.0.0.1:${port}/v1/text`);
  await device.synced();
  device.text().insert(0, "Kept");
  await device.synced();
  const saved = vi.spyOn(other.get(TextService), "save");
  await other.close();
  expect(saved).toHaveBeenCalledOnce();
});

test("only members with a good ticket open a page, and only one that exists", async () => {
  const name = await page();
  const [workspace] = name.split("/");
  expect(await open(name, "nonsense").refused()).toBe("signed_out");
  expect(await open(name, await ticketOf(eve)).refused()).toBe("not_a_member");
  expect(await open(`${workspace}/notes.items/${randomUUID()}`, await ticketOf(ada)).refused()).toBe("unknown_row");
});

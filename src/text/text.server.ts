import { Hocuspocus, type Document } from "@hocuspocus/server";
import { Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";
import { applyUpdate, encodeStateAsUpdate } from "yjs";
import { AccessLost, type Holder } from "../access/access-lost.js";
import { changesOf } from "./doc-name.js";
import { TextService } from "./text.service.js";

/** The most one document may hold (section 5 of the contract). */
export const DOC_BYTES = 5 * 1024 * 1024;

const CLOSED = { code: 4403, reason: "access_lost" };

/** Page text, synced with Hocuspocus over a WebSocket at `/v1/text`. */
@Injectable()
export class TextServer implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly sockets = new WebSocketServer({ noServer: true, maxPayload: DOC_BYTES + 1024 });
  /** How large each open document is, at most: what was loaded plus everything received since. */
  private readonly sizes = new WeakMap<Document, number>();

  private readonly hocuspocus = new Hocuspocus({
    quiet: true,
    onAuthenticate: async ({ token, documentName, connectionConfig }) => {
      const caller = await this.text.open(token, documentName);
      // Only we speak there, so nothing a device writes to it is kept.
      if (changesOf(documentName)) connectionConfig.readOnly = true;
      return { ...caller, ticket: token };
    },
    // Asked again: access may have been lost while the document was loading.
    connected: async ({ context, documentName, connection }) => {
      await this.text.open(context.ticket, documentName).catch(() => connection.close(CLOSED));
    },
    onLoadDocument: async ({ document, documentName }) => {
      if (changesOf(documentName)) return;
      const state = await this.text.load(documentName);
      if (state) applyUpdate(document, state);
      this.sizes.set(document, state?.length ?? 0);
    },
    beforeHandleMessage: async ({ document, update }) => {
      let size = (this.sizes.get(document) ?? 0) + update.length;
      // The count runs high, so measure properly before refusing anyone.
      if (size > DOC_BYTES) size = encodeStateAsUpdate(document).length + update.length;
      if (size > DOC_BYTES) throw Object.assign(new Error("Too large"), { code: 1009, reason: "too_large" });
      this.sizes.set(document, size);
    },
    // Called while Hocuspocus holds the document's save lock.
    onStoreDocument: async ({ document }) => {
      if (!changesOf(document.name)) await this.save(document);
    },
    /**
     * A device asks `{ type: "store", id }` once it has sent its changes, and is answered
     * `{ type: "stored", id }` when they are in the database. Messages are handled in the order
     * they were sent, so everything sent before the question is in what gets saved.
     */
    onStateless: async ({ connection, document, payload }) => {
      const id = storeRequest(payload);
      if (id === null || changesOf(document.name)) return;
      await document.saveMutex.runExclusive(() => this.save(document));
      connection.sendStateless(JSON.stringify({ type: "stored", id }));
    },
  });

  constructor(
    private readonly http: HttpAdapterHost,
    private readonly text: TextService,
    accessLost: AccessLost,
  ) {
    accessLost.listen((lost) => this.close(lost));
  }

  /** Devices that are listening pull the rows. */
  rowsChanged(workspaceId: string) {
    this.hocuspocus.documents.get(`${workspaceId}/_changes`)?.broadcastStateless("changed");
  }

  /** Their rows are gone, so nothing may be written to them any more. */
  closeDocuments(names: string[]) {
    for (const name of names) this.hocuspocus.documents.get(name)?.getConnections().forEach((connection) => connection.close(CLOSED));
  }

  onApplicationBootstrap() {
    const server = this.http.httpAdapter.getHttpServer() as Server;
    server.on("upgrade", (request, socket, head) => this.upgrade(request, socket, head));
  }

  /** Saves what is still waiting before the database connection closes. */
  async onModuleDestroy() {
    await this.hocuspocus.destroy();
    for (const socket of this.sockets.clients) socket.terminate();
  }

  private close(lost: (holder: Holder) => boolean) {
    for (const document of this.hocuspocus.documents.values()) {
      const workspaceId = document.name.split("/")[0]!;
      for (const connection of document.getConnections()) {
        if (lost({ ...connection.context, workspaceId })) connection.close(CLOSED);
      }
    }
  }

  private upgrade(request: IncomingMessage, socket: Duplex, head: Buffer) {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname !== "/v1/text") return void socket.destroy();
    this.sockets.handleUpgrade(request, socket, head, (ws: WebSocket) => {
      const connection = this.hocuspocus.handleConnection(ws, new Request(url));
      ws.on("message", (data: Buffer) => connection.handleMessage(new Uint8Array(data)));
      ws.on("close", (code, reason) => connection.handleClose({ code, reason: reason.toString() } as CloseEvent));
      // Too large and unreadable messages end here. The socket closes by itself.
      ws.on("error", () => {});
    });
  }

  /** Only while holding the document's save lock, so an older save cannot overwrite a newer one. */
  private async save(document: Document) {
    const state = encodeStateAsUpdate(document);
    await this.text.save(document.name, state);
    this.sizes.set(document, state.length);
  }
}

function storeRequest(payload: string): string | null {
  try {
    const { type, id } = JSON.parse(payload);
    return type === "store" && typeof id === "string" ? id : null;
  } catch {
    return null;
  }
}

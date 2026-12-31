import { Body, Controller, HttpCode, Param, Post } from "@nestjs/common";
import { z } from "zod";
import type { Caller } from "../auth/access-tokens.js";
import { CurrentCaller } from "../auth/auth.guard.js";
import { ApiError } from "../http/api-error.js";
import { parse } from "../http/parse.js";
import { isCollection } from "./op.js";
import { SyncService } from "./sync.service.js";

/** The most ops in one request (section 4.1 of the contract). */
const BATCH = 200;

const push = z.object({
  ops: z.array(
    z.object({
      opId: z.string(),
      collection: z.string(),
      key: z.string(),
      at: z.string(),
      fields: z.record(z.string(), z.unknown()),
    }),
  ),
});

/** For each collection the device asks about, how far it has got. `null` means from the start. */
const pull = z.object({
  cursors: z.record(
    z.string().refine(isCollection, "Not a collection name"),
    // Always a `next` we handed out. At most 15 digits, so it stays an exact number.
    z.string().regex(/^\d{1,15}$/, "Not a cursor").nullable(),
  ),
});

@Controller("v1/workspaces/:ws/sync")
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Post("push")
  @HttpCode(200)
  async push(@CurrentCaller() caller: Caller, @Param("ws") ws: string, @Body() body: unknown) {
    const { ops } = parse(push, body);
    if (ops.length > BATCH) throw new ApiError("too_large", `Send at most ${BATCH} changes at a time.`);
    return { results: await this.sync.push(caller.userId, ws, ops) };
  }

  @Post("pull")
  @HttpCode(200)
  async pull(@CurrentCaller() caller: Caller, @Param("ws") ws: string, @Body() body: unknown) {
    return { collections: await this.sync.pull(caller.userId, ws, parse(pull, body).cursors) };
  }
}

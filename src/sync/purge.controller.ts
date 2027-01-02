import { Body, Controller, HttpCode, Param, Post } from "@nestjs/common";
import { z } from "zod";
import type { Caller } from "../auth/access-tokens.js";
import { CurrentCaller } from "../auth/auth.guard.js";
import { ApiError } from "../http/api-error.js";
import { parse } from "../http/parse.js";
import { isCollection } from "./op.js";
import { SyncService } from "./sync.service.js";

/** The most keys in one request (section 4.4 of the contract). */
const KEYS = 200;

const purge = z.object({
  collection: z.string().refine(isCollection, "Not a collection name"),
  keys: z.array(z.guid()),
});

@Controller("v1/workspaces/:ws/purge")
export class PurgeController {
  constructor(private readonly sync: SyncService) {}

  @Post()
  @HttpCode(204)
  async purge(@CurrentCaller() caller: Caller, @Param("ws") ws: string, @Body() body: unknown) {
    const { collection, keys } = parse(purge, body);
    if (keys.length > KEYS) throw new ApiError("too_large", `Delete at most ${KEYS} at a time.`);
    await this.sync.purge(caller.userId, ws, collection, keys);
  }
}

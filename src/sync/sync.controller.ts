import { Body, Controller, HttpCode, Param, Post } from "@nestjs/common";
import { z } from "zod";
import type { Caller } from "../auth/access-tokens.js";
import { CurrentCaller } from "../auth/auth.guard.js";
import { parse } from "../http/parse.js";
import { SyncService } from "./sync.service.js";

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

@Controller("v1/workspaces/:ws/sync")
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Post("push")
  @HttpCode(200)
  async push(@CurrentCaller() caller: Caller, @Param("ws") ws: string, @Body() body: unknown) {
    return { results: await this.sync.push(caller.userId, ws, parse(push, body).ops) };
  }
}

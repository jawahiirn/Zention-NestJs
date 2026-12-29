import { Body, Controller, Delete, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { z } from "zod";
import type { Caller } from "../auth/access-tokens.js";
import { CurrentCaller } from "../auth/auth.guard.js";
import { parse, text } from "../http/parse.js";
import { publicWorkspace } from "./workspace.entity.js";
import { WorkspacesService } from "./workspaces.service.js";

const create = z.object({
  name: text(100),
  icon: text(100).nullable().optional(),
  iconColor: text(100).nullable().optional(),
});
const change = create.partial();
const confirm = z.object({ name: z.string() });

@Controller("v1/workspaces")
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Post()
  async create(@CurrentCaller() caller: Caller, @Body() body: unknown) {
    return { workspace: publicWorkspace(await this.workspaces.create(caller.userId, parse(create, body))) };
  }

  @Patch(":ws")
  async change(@CurrentCaller() caller: Caller, @Param("ws") id: string, @Body() body: unknown) {
    return { workspace: publicWorkspace(await this.workspaces.change(caller.userId, id, parse(change, body))) };
  }

  @Post(":ws/restore")
  @HttpCode(200)
  async restore(@CurrentCaller() caller: Caller, @Param("ws") id: string) {
    return { workspace: publicWorkspace(await this.workspaces.restore(caller.userId, id)) };
  }

  @Delete(":ws")
  @HttpCode(204)
  async delete(@CurrentCaller() caller: Caller, @Param("ws") id: string, @Body() body: unknown) {
    await this.workspaces.delete(caller.userId, id, parse(confirm, body).name);
  }
}

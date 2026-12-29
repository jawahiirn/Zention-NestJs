import { Controller, Delete, Get, HttpCode, Param, Res } from "@nestjs/common";
import type { Response } from "express";
import { ApiError } from "../http/api-error.js";
import { publicUser, UsersService } from "../users/users.service.js";
import { WorkspacesService } from "../workspaces/workspaces.service.js";
import type { Caller } from "./access-tokens.js";
import { CurrentCaller } from "./auth.guard.js";
import { clearTokenCookies } from "./cookies.js";
import { SessionsService } from "./sessions.service.js";

@Controller("v1/me")
export class MeController {
  constructor(
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
    private readonly workspaces: WorkspacesService,
  ) {}

  @Get()
  async me(@CurrentCaller() caller: Caller) {
    const user = await this.users.find(caller.userId);
    if (!user) throw new ApiError("signed_out", "Please sign in.");
    return { user: publicUser(user), workspaces: await this.workspaces.listFor(user.id) };
  }

  @Get("deleted-workspaces")
  listDeleted(@CurrentCaller() caller: Caller) {
    return this.workspaces.listDeleted(caller.userId);
  }

  @Get("sessions")
  async list(@CurrentCaller() caller: Caller) {
    return { sessions: await this.sessions.list(caller) };
  }

  @Delete("sessions/:id")
  @HttpCode(204)
  async end(
    @CurrentCaller() caller: Caller,
    @Param("id") id: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.sessions.end(caller, id);
    if (id === caller.sessionId) clearTokenCookies(response);
  }

  @Delete("sessions")
  @HttpCode(204)
  async endOthers(@CurrentCaller() caller: Caller) {
    await this.sessions.endOthers(caller);
  }
}

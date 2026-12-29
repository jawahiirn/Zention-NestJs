import { Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import type { Caller } from "../auth/access-tokens.js";
import { CurrentCaller } from "../auth/auth.guard.js";
import { publicInvitation } from "./invitation.entity.js";
import { InvitationsService } from "./invitations.service.js";
import { publicWorkspace } from "./workspace.entity.js";

/** The invitations a person received. */
@Controller("v1/me/invitations")
export class MyInvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get()
  async list(@CurrentCaller() caller: Caller) {
    const invitations = await this.invitations.listFor(caller.userId);
    return invitations.map((one) => ({ ...publicInvitation(one), workspace: publicWorkspace(one.workspace) }));
  }

  /** Answers like an entry of `GET /v1/me`, so the app can open the workspace right away. */
  @Post(":id/accept")
  @HttpCode(200)
  async accept(@CurrentCaller() caller: Caller, @Param("id") id: string) {
    const { workspace, role } = await this.invitations.accept(caller.userId, id);
    return { workspace: publicWorkspace(workspace), role };
  }

  @Post(":id/decline")
  @HttpCode(204)
  async decline(@CurrentCaller() caller: Caller, @Param("id") id: string) {
    await this.invitations.decline(caller.userId, id);
  }
}

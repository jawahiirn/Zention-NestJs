import { Body, Controller, Delete, Get, HttpCode, Param, Post } from "@nestjs/common";
import { z } from "zod";
import type { Caller } from "../auth/access-tokens.js";
import { CurrentCaller } from "../auth/auth.guard.js";
import { parse } from "../http/parse.js";
import { publicInvitation } from "./invitation.entity.js";
import { InvitationsService } from "./invitations.service.js";
import { ROLES } from "./member.entity.js";

const send = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()), role: z.enum(ROLES) });

@Controller("v1/workspaces/:ws/invitations")
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get()
  async list(@CurrentCaller() caller: Caller, @Param("ws") ws: string) {
    return (await this.invitations.list(caller.userId, ws)).map(publicInvitation);
  }

  @Post()
  async send(@CurrentCaller() caller: Caller, @Param("ws") ws: string, @Body() body: unknown) {
    const { email, role } = parse(send, body);
    return publicInvitation(await this.invitations.send(caller.userId, ws, email, role));
  }

  @Delete(":id")
  @HttpCode(204)
  async withdraw(@CurrentCaller() caller: Caller, @Param("ws") ws: string, @Param("id") id: string) {
    await this.invitations.withdraw(caller.userId, ws, id);
  }
}

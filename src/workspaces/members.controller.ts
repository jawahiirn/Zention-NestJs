import { Body, Controller, Delete, Get, HttpCode, Param, Patch } from "@nestjs/common";
import { z } from "zod";
import type { Caller } from "../auth/access-tokens.js";
import { CurrentCaller } from "../auth/auth.guard.js";
import { parse } from "../http/parse.js";
import { publicUser } from "../users/users.service.js";
import { ROLES, type Member } from "./member.entity.js";
import { MembersService } from "./members.service.js";

const change = z.object({ role: z.enum(ROLES) });

const publicMember = ({ id, user, role, joinedAt }: Member) => ({ id, user: publicUser(user), role, joinedAt });

@Controller("v1/workspaces/:ws/members")
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get()
  async list(@CurrentCaller() caller: Caller, @Param("ws") ws: string) {
    return (await this.members.list(caller.userId, ws)).map(publicMember);
  }

  @Patch(":id")
  async change(
    @CurrentCaller() caller: Caller,
    @Param("ws") ws: string,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return publicMember(await this.members.changeRole(caller.userId, ws, id, parse(change, body).role));
  }

  @Delete(":id")
  @HttpCode(204)
  async remove(@CurrentCaller() caller: Caller, @Param("ws") ws: string, @Param("id") id: string) {
    await this.members.remove(caller.userId, ws, id);
  }
}

import { Controller, Get } from "@nestjs/common";
import { ApiError } from "../http/api-error.js";
import { publicUser, UsersService } from "../users/users.service.js";
import type { Caller } from "./access-tokens.js";
import { CurrentCaller } from "./auth.guard.js";

@Controller("v1/me")
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get()
  async me(@CurrentCaller() caller: Caller) {
    const user = await this.users.find(caller.userId);
    if (!user) throw new ApiError("signed_out", "Please sign in.");
    // Workspaces are a later part.
    return { user: publicUser(user), workspaces: [] };
  }
}

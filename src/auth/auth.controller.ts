import { Body, Controller, HttpCode, Post } from "@nestjs/common";
import { ApiError } from "../http/api-error.js";
import { publicUser, UsersService } from "../users/users.service.js";
import { Google } from "./google.js";

@Controller("v1/auth")
export class AuthController {
  constructor(
    private readonly google: Google,
    private readonly users: UsersService,
  ) {}

  @Post("google")
  @HttpCode(200)
  async signIn(@Body() body: { idToken?: unknown } | undefined) {
    if (typeof body?.idToken !== "string") throw new ApiError("invalid_request", "idToken is missing.");
    const user = await this.users.fromGoogle(await this.google.check(body.idToken));
    return { user: publicUser(user) };
  }
}

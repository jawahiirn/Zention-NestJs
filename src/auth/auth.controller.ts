import { Body, Controller, HttpCode, Post, Req, Res, UseGuards } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { ApiError } from "../http/api-error.js";
import { publicUser, UsersService } from "../users/users.service.js";
import type { Caller } from "./access-tokens.js";
import { CurrentCaller, Public } from "./auth.guard.js";
import { clearTokenCookies, readCookie, REFRESH_COOKIE, setTokenCookies } from "./cookies.js";
import { deviceName } from "./device-name.js";
import { Google } from "./google.js";
import { SessionsService } from "./sessions.service.js";

@Controller("v1/auth")
export class AuthController {
  constructor(
    private readonly google: Google,
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
  ) {}

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post("google")
  @HttpCode(200)
  async signIn(
    @Body() body: { idToken?: unknown } | undefined,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (typeof body?.idToken !== "string") throw new ApiError("invalid_request", "idToken is missing.");
    const user = await this.users.fromGoogle(await this.google.check(body.idToken));
    const tokens = await this.sessions.start(user.id, deviceName(request.headers["user-agent"]));
    // The session this browser had is replaced. Left open, one device would be listed twice.
    await this.sessions.signOut(readCookie(request, REFRESH_COOKIE));
    setTokenCookies(response, tokens);
    return { user: publicUser(user) };
  }

  @Public()
  @Post("refresh")
  @HttpCode(204)
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    try {
      setTokenCookies(response, await this.sessions.renew(readCookie(request, REFRESH_COOKIE)));
    } catch (error) {
      // Only when the session is really over. After a crash the device keeps its tokens.
      if (error instanceof ApiError) clearTokenCookies(response);
      throw error;
    }
  }

  @Post("socket-ticket")
  @HttpCode(200)
  socketTicket(@CurrentCaller() caller: Caller) {
    return this.sessions.ticketFor(caller);
  }

  /** Works with an expired access token too, so it asks only for the refresh token. */
  @Public()
  @Post("sign-out")
  @HttpCode(204)
  async signOut(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.sessions.signOut(readCookie(request, REFRESH_COOKIE));
    clearTokenCookies(response);
  }
}

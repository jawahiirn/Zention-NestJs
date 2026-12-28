import { createParamDecorator, Injectable, SetMetadata, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { AccessTokens, type Caller } from "./access-tokens.js";
import { ACCESS_COOKIE, readCookie } from "./cookies.js";

const PUBLIC = "public";
type SignedInRequest = Request & { caller?: Caller };

/** Lets a request through without signing in. Everything else needs it. */
export const Public = () => SetMetadata(PUBLIC, true);

/** Gives a handler the caller that the guard found. */
export const CurrentCaller = createParamDecorator(
  (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<SignedInRequest>().caller,
);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accessTokens: AccessTokens,
  ) {}

  async canActivate(context: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [context.getHandler(), context.getClass()])) return true;
    const request = context.switchToHttp().getRequest<SignedInRequest>();
    request.caller = await this.accessTokens.read(readCookie(request, ACCESS_COOKIE));
    return true;
  }
}

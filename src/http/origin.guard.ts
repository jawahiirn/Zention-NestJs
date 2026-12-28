import { Inject, Injectable, type CanActivate, type ExecutionContext } from "@nestjs/common";
import type { Request } from "express";
import { CONFIG, type Config } from "../config.js";
import { ApiError } from "./api-error.js";

/** Accepts changes only from our own site, so another site cannot use someone's cookies. */
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    if (request.method === "GET" || request.method === "HEAD") return true;
    if (request.headers.origin === this.config.appOrigin) return true;
    throw new ApiError("not_allowed", "This request did not come from the Zention app.");
  }
}

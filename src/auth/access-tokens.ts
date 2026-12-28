import { Inject, Injectable } from "@nestjs/common";
import { errors, jwtVerify, SignJWT } from "jose";
import { CONFIG, type Config } from "../config.js";
import { ApiError } from "../http/api-error.js";
import { keyFor } from "./secrets.js";

/** Who sends a request, and from which signed-in device. */
export interface Caller {
  userId: string;
  sessionId: string;
}

const LIFETIME_SECONDS = 10 * 60;

@Injectable()
export class AccessTokens {
  private readonly key: Uint8Array;

  constructor(@Inject(CONFIG) config: Config) {
    this.key = keyFor(config.authSecret, "access token");
  }

  /** Roles are left out on purpose: they are looked up, so a changed role counts at once. */
  issue({ userId, sessionId }: Caller): Promise<string> {
    return new SignJWT({ sid: sessionId })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(userId)
      .setExpirationTime(Math.floor(Date.now() / 1000) + LIFETIME_SECONDS)
      .sign(this.key);
  }

  async read(token: string | undefined): Promise<Caller> {
    if (!token) throw new ApiError("signed_out", "Please sign in.");
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: ["HS256"],
        requiredClaims: ["exp", "sub", "sid"],
      });
      return { userId: payload.sub as string, sessionId: payload.sid as string };
    } catch (error) {
      if (error instanceof errors.JWTExpired) throw new ApiError("token_expired", "Renew the access token.");
      throw new ApiError("signed_out", "Please sign in.");
    }
  }
}

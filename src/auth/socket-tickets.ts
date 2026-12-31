import { Inject, Injectable } from "@nestjs/common";
import { jwtVerify, SignJWT } from "jose";
import { CONFIG, type Config } from "../config.js";
import type { Caller } from "./access-tokens.js";
import { keyFor } from "./secrets.js";

const LIFETIME_SECONDS = 5 * 60;

/**
 * What a device shows when it opens the live connection, where its cookies do not travel
 * (section 5 of the contract). It works for every document until it ends.
 */
@Injectable()
export class SocketTickets {
  private readonly key: Uint8Array;

  constructor(@Inject(CONFIG) config: Config) {
    this.key = keyFor(config.authSecret, "socket ticket");
  }

  async issue({ userId, sessionId }: Caller) {
    const ends = Math.floor(Date.now() / 1000) + LIFETIME_SECONDS;
    const ticket = await new SignJWT({ sid: sessionId })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(userId)
      .setExpirationTime(ends)
      .sign(this.key);
    return { ticket, expiresAt: new Date(ends * 1000) };
  }

  /** Throws when the ticket is not ours, or has ended. */
  async read(ticket: string): Promise<Caller> {
    const { payload } = await jwtVerify(ticket, this.key, { algorithms: ["HS256"], requiredClaims: ["exp", "sub", "sid"] });
    return { userId: payload.sub as string, sessionId: payload.sid as string };
  }
}

import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { LessThan, Repository } from "typeorm";
import { AccessTokens } from "./access-tokens.js";
import { hash, randomText } from "./secrets.js";
import { Session } from "./session.entity.js";

export const SESSION_DAYS = 90;

export interface Tokens {
  access: string;
  refresh: string;
}

@Injectable()
export class SessionsService {
  constructor(
    @InjectRepository(Session) private readonly sessions: Repository<Session>,
    private readonly accessTokens: AccessTokens,
  ) {}

  /** Signs in one device. The person's other devices are left alone. */
  async start(userId: string, device: string): Promise<Tokens> {
    await this.sessions.delete({ userId, expiresAt: LessThan(new Date()) });
    const id = randomUUID();
    const refresh = `${id}.${randomText()}`;
    await this.sessions.insert({ id, userId, device, refreshHash: hash(refresh), expiresAt: sessionEnd() });
    return { access: await this.accessTokens.issue({ userId, sessionId: id }), refresh };
  }
}

const sessionEnd = () => new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { LessThan, Repository, type EntityManager } from "typeorm";
import { CONFIG, type Config } from "../config.js";
import { ApiError } from "../http/api-error.js";
import { AccessTokens } from "./access-tokens.js";
import { derive, hash, keyFor, randomText } from "./secrets.js";
import { Session } from "./session.entity.js";

export const SESSION_DAYS = 90;

export interface Tokens {
  access: string;
  refresh: string;
}

@Injectable()
export class SessionsService {
  private readonly refreshKey: Buffer;

  constructor(
    @Inject(CONFIG) config: Config,
    @InjectRepository(Session) private readonly sessions: Repository<Session>,
    private readonly accessTokens: AccessTokens,
  ) {
    this.refreshKey = keyFor(config.authSecret, "refresh token");
  }

  /** Signs in one device. The person's other devices are left alone. */
  async start(userId: string, device: string): Promise<Tokens> {
    await this.sessions.delete({ userId, expiresAt: LessThan(new Date()) });
    const id = randomUUID();
    const refresh = `${id}.${randomText()}`;
    await this.sessions.insert({ id, userId, device, refreshHash: hash(refresh), expiresAt: sessionEnd() });
    return { access: await this.accessTokens.issue({ userId, sessionId: id }), refresh };
  }

  /**
   * Replaces a refresh token. The replaced one keeps working until its successor is used, so an
   * answer lost on the way signs nobody out. The successor is worked out from the old token, so
   * asking twice, even at the same moment, gives the same one.
   */
  async renew(token: string | undefined): Promise<Tokens> {
    const id = token && sessionIdOf(token);
    const renewed = id && (await this.sessions.manager.transaction((db) => this.replace(db, id, token)));
    if (!renewed) throw new ApiError("signed_out", "Please sign in.");
    return { access: await this.accessTokens.issue(renewed.caller), refresh: renewed.refresh };
  }

  /** Ends the session a refresh token belongs to. An old token will do: that would end it anyway. */
  async signOut(token: string | undefined) {
    const id = token && sessionIdOf(token);
    if (id) await this.sessions.delete(id);
  }

  private async replace(db: EntityManager, id: string, token: string) {
    // The lock makes requests for the same session wait for each other.
    const session = await db.findOne(Session, { where: { id }, lock: { mode: "pessimistic_write" } });
    if (!session || session.expiresAt <= new Date()) return null;
    const used = hash(token);
    if (used !== session.refreshHash && used !== session.previousRefreshHash) {
      // An older token came back, so there are two holders and one of them copied it. We cannot
      // tell which, so this session ends for both. The person's other devices stay signed in.
      await db.delete(Session, id);
      return null;
    }
    const refresh = `${id}.${derive(this.refreshKey, token)}`;
    await db.update(Session, id, {
      refreshHash: hash(refresh),
      previousRefreshHash: used,
      lastUsedAt: new Date(),
      expiresAt: sessionEnd(),
    });
    return { caller: { userId: session.userId, sessionId: id }, refresh };
  }
}

/** A refresh token is the session's id, a dot, and the secret. */
const sessionIdOf = (token: string) => /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.[\w-]+$/.exec(token)?.[1];

const sessionEnd = () => new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

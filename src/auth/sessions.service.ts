import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { LessThan, MoreThan, Not, Repository, type EntityManager } from "typeorm";
import { AccessLost } from "../access/access-lost.js";
import { CONFIG, type Config } from "../config.js";
import { ApiError } from "../http/api-error.js";
import { AccessTokens, type Caller } from "./access-tokens.js";
import { derive, hash, keyFor, randomText } from "./secrets.js";
import { Session } from "./session.entity.js";
import { SocketTickets } from "./socket-tickets.js";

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
    private readonly socketTickets: SocketTickets,
    private readonly accessLost: AccessLost,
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
    if (!renewed) {
      // The session may just have ended, because an old token came back.
      if (id && !(await this.sessions.existsBy({ id }))) this.ended(id);
      throw new ApiError("signed_out", "Please sign in.");
    }
    return { access: await this.accessTokens.issue(renewed.caller), refresh: renewed.refresh };
  }

  /** Ends the session a refresh token belongs to. An old token will do: that would end it anyway. */
  async signOut(token: string | undefined) {
    const id = token && sessionIdOf(token);
    if (!id) return;
    await this.sessions.delete(id);
    this.ended(id);
  }

  /** The person's signed-in devices, the last used one first. */
  async list(caller: Caller) {
    await this.mustBeOpen(caller);
    const sessions = await this.sessions.find({
      where: { userId: caller.userId, expiresAt: MoreThan(new Date()) },
      order: { lastUsedAt: "DESC" },
    });
    return sessions.map(({ id, device, createdAt, lastUsedAt }) => ({
      id,
      device,
      createdAt,
      lastUsedAt,
      current: id === caller.sessionId,
    }));
  }

  async end(caller: Caller, id: string) {
    await this.mustBeOpen(caller);
    // Someone else's session is "not found" too, so ids cannot be probed.
    const { affected } = isSessionId(id) ? await this.sessions.delete({ id, userId: caller.userId }) : { affected: 0 };
    if (!affected) throw new ApiError("not_found", "That device is not signed in.");
    this.ended(id);
  }

  async endOthers(caller: Caller) {
    await this.mustBeOpen(caller);
    await this.sessions.delete({ userId: caller.userId, id: Not(caller.sessionId) });
    this.accessLost.tell((one) => one.userId === caller.userId && one.sessionId !== caller.sessionId);
  }

  /** Only a session that has not ended gets a ticket for the live connection. */
  async ticketFor(caller: Caller) {
    await this.mustBeOpen(caller);
    return this.socketTickets.issue(caller);
  }

  private ended(sessionId: string) {
    this.accessLost.tell((one) => one.sessionId === sessionId);
  }

  /** Who a ticket belongs to, as long as that session has not ended. */
  async holderOf(ticket: string): Promise<Caller> {
    const caller = await this.socketTickets.read(ticket);
    await this.mustBeOpen(caller);
    return caller;
  }

  /**
   * An access token works for up to 10 minutes after its session ended. That is accepted elsewhere,
   * but not here: a device that was thrown out must not throw out the others.
   */
  private async mustBeOpen({ userId, sessionId }: Caller) {
    const open = await this.sessions.existsBy({ id: sessionId, userId, expiresAt: MoreThan(new Date()) });
    if (!open) throw new ApiError("signed_out", "Please sign in.");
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

const isSessionId = (text = "") => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(text);

/** A refresh token is the session's id, a dot, and the secret. */
function sessionIdOf(token: string) {
  const id = token.split(".")[0];
  return isSessionId(id) ? id : undefined;
}

const sessionEnd = () => new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

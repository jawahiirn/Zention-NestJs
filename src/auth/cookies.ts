import type { CookieOptions, Response } from "express";
import { SESSION_DAYS, type Tokens } from "./sessions.service.js";

export const ACCESS_COOKIE = "zention_access";
export const REFRESH_COOKIE = "zention_refresh";

/** Paths as the browser sees them: Netlify adds `/api` in front. */
const options = (path: string): CookieOptions => ({ httpOnly: true, secure: true, sameSite: "lax", path });
const access = options("/api");
const refresh = options("/api/v1/auth");

export function setTokenCookies(response: Response, tokens: Tokens) {
  // The access cookie outlives its token on purpose. If the browser dropped it, a request
  // would look signed out, when the device only has to renew.
  const maxAge = SESSION_DAYS * 24 * 60 * 60 * 1000;
  response.cookie(ACCESS_COOKIE, tokens.access, { ...access, maxAge });
  response.cookie(REFRESH_COOKIE, tokens.refresh, { ...refresh, maxAge });
}

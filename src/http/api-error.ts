import { HttpException } from "@nestjs/common";

/** The codes of the contract, with the status each belongs to. */
const statusOf = {
  invalid_request: 400,
  token_expired: 401,
  signed_out: 401,
  not_allowed: 403,
  not_a_member: 403,
  not_found: 404,
  conflict: 409,
  too_large: 413,
  app_too_old: 426,
  too_many_requests: 429,
} as const;

export type ErrorCode = keyof typeof statusOf;

/** An error the device can act on. `message` is for people. */
export class ApiError extends HttpException {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message, statusOf[code]);
  }
}

import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import type { Response } from "express";
import { ApiError, type ErrorCode } from "./api-error.js";

/** For errors that come from Nest or Express and not from our own code. */
const codeOf: Record<number, ErrorCode> = {
  401: "signed_out",
  403: "not_allowed",
  404: "not_found",
  409: "conflict",
  413: "too_large",
  429: "too_many_requests",
};

/** Gives every error the shape of the contract: `{ error: { code, message } }`. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const status = statusOf(error);
    if (status >= 500) {
      // The reason may hold private details, so it goes to the log and not to the device.
      this.logger.error(error instanceof Error ? error.stack : error);
      response.status(status).json({ error: { code: "server_error", message: "Something went wrong." } });
      return;
    }
    const code = error instanceof ApiError ? error.code : (codeOf[status] ?? "invalid_request");
    response.status(status).json({ error: { code, message: (error as Error).message } });
  }
}

function statusOf(error: unknown): number {
  if (error instanceof HttpException) return error.getStatus();
  // Express reports an unreadable or too large body this way.
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === "number" && status >= 400 && status < 500 ? status : 500;
}

import { z } from "zod";
import { ApiError } from "./api-error.js";

/** Reads a request body. Fields we do not know are ignored, as the contract says. */
export function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body ?? {});
  if (!result.success) throw new ApiError("invalid_request", z.prettifyError(result.error));
  return result.data;
}

/** Postgres cannot store the zero character, so it is refused here. */
export const text = (max: number) =>
  z.string().trim().min(1).max(max).refine((value) => !value.includes("\0"), "Not allowed in text");

export const isUuid = (value: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

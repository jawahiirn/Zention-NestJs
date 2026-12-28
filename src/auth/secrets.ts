import { createHash, createHmac, randomBytes } from "node:crypto";

/** A separate key for each purpose, so something signed for one is useless for another. */
export const keyFor = (secret: string, purpose: string) => createHmac("sha256", secret).update(purpose).digest();

/** Text that looks random, but is always the same for the same key and input. */
export const derive = (key: Buffer, text: string) => createHmac("sha256", key).update(text).digest("base64url");

export const randomText = () => randomBytes(32).toString("base64url");

export const hash = (text: string) => createHash("sha256").update(text).digest("hex");

import { Inject, Injectable } from "@nestjs/common";
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { CONFIG, type Config } from "../config.js";
import { ApiError } from "../http/api-error.js";

/** Google's public keys. Tests put their own here. */
export const GOOGLE_KEYS = Symbol("GOOGLE_KEYS");
export const googleKeys = {
  provide: GOOGLE_KEYS,
  useFactory: () => createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs")),
};

/** What can be wrong with the token itself. Anything else, such as no answer from Google, is a server error. */
const badToken = [
  errors.JWTClaimValidationFailed,
  errors.JWTExpired,
  errors.JWTInvalid,
  errors.JWSInvalid,
  errors.JWSSignatureVerificationFailed,
  errors.JWKSNoMatchingKey,
  errors.JOSEAlgNotAllowed,
];

export interface GooglePerson {
  googleId: string;
  email: string;
  name: string;
}

@Injectable()
export class Google {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(GOOGLE_KEYS) private readonly keys: JWTVerifyGetKey,
  ) {}

  /** Accepts a token only if Google made it for Zention and has confirmed the email. */
  async check(idToken: string): Promise<GooglePerson> {
    const { payload } = await jwtVerify(idToken, this.keys, {
      algorithms: ["RS256"],
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: this.config.googleClientId,
      requiredClaims: ["exp", "sub", "email"],
    }).catch((error: unknown) => {
      if (badToken.some((type) => error instanceof type)) {
        throw new ApiError("signed_out", "Google did not confirm this sign-in. Please try again.");
      }
      throw error;
    });
    if (payload.email_verified !== true) {
      throw new ApiError("not_allowed", "Google has not confirmed this email address.");
    }
    const email = payload.email as string;
    const name = typeof payload.name === "string" && payload.name ? payload.name : email;
    return { googleId: payload.sub as string, email, name };
  }
}

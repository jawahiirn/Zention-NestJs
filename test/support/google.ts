import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";

const { publicKey, privateKey } = await generateKeyPair("RS256");
export const testGoogleKeys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), alg: "RS256" }] });

/** A token like Google's, signed with the key the test app trusts. */
export function googleToken(claims: Record<string, unknown> = {}, key = privateKey) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: "https://accounts.google.com",
    aud: "zention-test",
    sub: "google-ada",
    email: "ada@example.com",
    email_verified: true,
    name: "Ada",
    iat: now,
    exp: now + 3600,
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256" })
    .sign(key);
}

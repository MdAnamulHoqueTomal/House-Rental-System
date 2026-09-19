import jwt from "jsonwebtoken";

import type { UserRole } from "@rental/contracts";

/** Fixed issuer claim embedded in every access JWT. */
const ISSUER = "rental-platform" as const;

/** Fixed audience claim embedded in every access JWT. */
const AUDIENCE = "rental-platform-api" as const;

/**
 * The fully typed, decoded payload of a verified access JWT.
 * All claims are explicit; no extraneous keys are permitted.
 */
export interface AccessTokenPayload {
  /** MongoDB ObjectId string of the authenticated user. */
  sub: string;
  /** The user's application role at token-issue time. Verified live on every request. */
  role: UserRole;
  /** Random UUID that prevents JWT-level replay. */
  jti: string;
  /** Refresh-session record bound to this access token. */
  sid?: string;
  /** Fixed issuer — must equal "rental-platform". */
  iss: typeof ISSUER;
  /** Fixed audience — must equal "rental-platform-api". */
  aud: typeof AUDIENCE;
}

/**
 * Signs a short-lived access JWT with issuer, audience, role, and jti claims.
 *
 * @param payload    - Core payload: user ID, role, and unique jti.
 * @param secret     - The ACCESS_TOKEN_SECRET from environment configuration.
 * @param ttlMinutes - Token lifetime in minutes (should be 15 per spec).
 * @returns A signed JWT string.
 */
export function signAccessToken(
  payload: Omit<AccessTokenPayload, "iss" | "aud">,
  secret: string,
  ttlMinutes: number,
): string {
  return jwt.sign(payload, secret, {
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: `${ttlMinutes}m`,
  });
}

/**
 * Verifies a JWT string against the secret and expected issuer/audience.
 *
 * @param token  - The raw bearer token from the Authorization header.
 * @param secret - The ACCESS_TOKEN_SECRET from environment configuration.
 * @returns The decoded, type-safe AccessTokenPayload.
 * @throws {JsonWebTokenError} If the signature is invalid.
 * @throws {TokenExpiredError} If the token has expired.
 */
export function verifyAccessToken(token: string, secret: string): AccessTokenPayload {
  return jwt.verify(token, secret, {
    issuer: ISSUER,
    audience: AUDIENCE,
  }) as AccessTokenPayload;
}

/**
 * Email verification token utilities.
 *
 * Generates and hashes the one-time, time-limited tokens used to verify a user's
 * email address after registration. Follows the same opaque-token-with-hash pattern
 * as the refresh session tokens:
 *
 * - The **raw token** is sent to the user via email and never stored.
 * - The **SHA-256 hash** of the raw token is stored in the User document.
 * - On verification, the submitted raw token is hashed and compared to the stored hash.
 *
 * Token TTL: 24 hours from generation.
 *
 * @module verification-token
 */

import { generateOpaqueToken, hashToken } from "./crypto.js";

/** The lifetime of a verification token in milliseconds (24 hours). */
export const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

/** The lifetime of a password-reset token in milliseconds (one hour). */
export const PASSWORD_RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

/** Admin invitations remain valid for 24 hours and are single-use. */
export const ADMIN_INVITATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * The result of generating an email verification token.
 */
export interface VerificationToken {
  /**
   * The raw 64-character hex token.
   * This value is sent to the user via email and MUST NOT be stored in the database.
   */
  rawToken: string;
  /**
   * The SHA-256 hex digest of {@link rawToken}.
   * This is the value stored in `User.emailVerificationTokenHash`.
   */
  hash: string;
  /**
   * Absolute expiry timestamp — 24 hours from the moment of generation.
   * Stored in `User.emailVerificationTokenExpiresAt`.
   */
  expiresAt: Date;
}

/**
 * Generates a cryptographically random email verification token.
 *
 * Usage:
 * ```ts
 * const { rawToken, hash, expiresAt } = generateVerificationToken();
 * // Store hash + expiresAt in User document
 * // Send rawToken to the user's email address
 * ```
 *
 * @returns A {@link VerificationToken} containing the raw token, its hash, and expiry.
 */
export function generateVerificationToken(): VerificationToken {
  return generateOneTimeToken(VERIFICATION_TOKEN_TTL_MS);
}

/**
 * Generates a cryptographically random one-time password-reset token.
 * Only its hash is stored; the raw token is included exclusively in the reset email.
 *
 * @returns A one-hour {@link VerificationToken}-shaped token value.
 */
export function generatePasswordResetToken(): VerificationToken {
  return generateOneTimeToken(PASSWORD_RESET_TOKEN_TTL_MS);
}

export function generateAdminInvitationToken(): VerificationToken {
  return generateOneTimeToken(ADMIN_INVITATION_TOKEN_TTL_MS);
}

/** Generates a one-time token with the supplied absolute lifetime. */
function generateOneTimeToken(ttlMs: number): VerificationToken {
  const rawToken = generateOpaqueToken(32); // 64 hex chars = 256 bits of entropy
  const hash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + ttlMs);

  return { rawToken, hash, expiresAt };
}

import { findUserByEmail, markEmailVerified } from "../repositories/user.repository.js";

/**
 * Development-only service operations.
 *
 * This module must never be imported in production-critical paths.
 * It exists purely to support the /api/v1/dev/* convenience routes
 * used during local development and testing.
 *
 * @module dev.service
 */

export interface VerifyEmailResult {
  email: string;
  emailVerifiedAt: Date;
}

/**
 * Manually marks a user's email as verified.
 * For local development only — simulates the Phase 7 email verification click-through.
 *
 * @param email - The email address to verify.
 * @returns The updated user's email and verification timestamp, or null if not found.
 */
export async function devVerifyEmail(email: string): Promise<VerifyEmailResult | null> {
  const user = await findUserByEmail(email);
  if (!user) return null;
  const updated = await markEmailVerified(user._id);
  return { email: updated!.email, emailVerifiedAt: updated!.emailVerifiedAt! };
}

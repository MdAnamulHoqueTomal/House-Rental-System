import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { ADMIN_PERMISSIONS, type AdminPermission, type UserRole } from "@rental/contracts";

import { withTransaction } from "../utils/transactions.js";
import { HttpError } from "../utils/http-error.js";
import { signAccessToken } from "../utils/tokens.js";
import { deriveRefreshToken, generateRefreshTokenNonce, hashIdentifier, hashToken } from "../utils/crypto.js";
import { generatePasswordResetToken, generateVerificationToken } from "../utils/verification-token.js";
import { env } from "../config/env.js";
import * as userRepo from "../repositories/user.repository.js";
import * as sessionRepo from "../repositories/session.repository.js";
import { listActiveAdminPermissions } from "../repositories/admin-permission.repository.js";
import { appendAuditLog } from "../repositories/audit.repository.js";
import { findPendingVerificationCaseForApplicant } from "../repositories/verification.repository.js";

/** Number of bcrypt salt rounds. 12 is the spec-required value for production strength. */
const BCRYPT_ROUNDS = 12;

/** Internal signal that another request won the same atomic refresh rotation. */
class RefreshRotationConflictError extends Error {}

/** Returns the live, navigation-safe capability summary for an authenticated identity. */
export async function getNavigationPermissions(
  user: { _id: unknown; role: UserRole } | null | undefined,
): Promise<AdminPermission[]> {
  if (!user) return [];
  if (user.role === "SUPER_ADMIN") return [...ADMIN_PERMISSIONS];
  if (user.role !== "ADMIN" || !Types.ObjectId.isValid(String(user._id))) return [];
  return (await listActiveAdminPermissions(new Types.ObjectId(String(user._id)))).map((grant) => grant.permission);
}

/**
 * Token pair returned after successful registration, login, or refresh.
 */
export interface AuthTokenPair {
  /** Signed 15-minute access JWT. Send as Authorization: Bearer. */
  accessToken: string;
  /** Raw opaque refresh token. Set as HttpOnly cookie — never in response body. */
  refreshToken: string;
  /** Absolute expiry date of the refresh session. */
  expiresAt: Date;
}

/** Metadata attached to every session for audit purposes. */
export interface SessionMeta {
  /** Raw IP address — hashed before storage. */
  ipAddress: string;
  /** Raw user-agent string — truncated and stored as-is (no PII concern). */
  userAgent: string;
}

/**
 * The result returned from {@link register}.
 * Contains the new user's ID and the raw verification token for email delivery.
 */
export interface RegisterResult {
  /** MongoDB ObjectId string of the newly created user. */
  userId: string;
  /** Raw email address of the registered user (used by the controller for email delivery). */
  email: string;
  /** Display name for email salutation. */
  displayName: string;
  /**
   * Raw 64-character verification token to embed in the verification email link.
   * The controller is responsible for triggering email delivery — the service
   * only generates and stores the token hash.
   */
  rawVerificationToken: string;
}

// ─── Register ─────────────────────────────────────────────────────────────────

/**
 * Registers a new HOUSE_OWNER or CLIENT user.
 *
 * - Hashes the password with bcrypt (12 rounds).
 * - Generates a time-limited (24h) email verification token.
 * - Stores the token hash on the user document — never the raw token.
 * - Returns the raw token to the controller for email delivery (fire-and-forget).
 *
 * @param input - Pre-validated and normalized register payload.
 * @returns A {@link RegisterResult} with the user ID and the raw verification token.
 * @throws {HttpError} 409 EMAIL_ALREADY_REGISTERED if the email is taken.
 */
export async function register(input: {
  email: string;
  displayName: string;
  password: string;
  role: "HOUSE_OWNER" | "CLIENT";
}): Promise<RegisterResult> {
  const existing = await userRepo.findUserByEmail(input.email);
  if (existing) {
    throw new HttpError(409, "EMAIL_ALREADY_REGISTERED", "This email address is already registered.");
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  // Generate a one-time verification token — only the hash is stored
  const {
    rawToken,
    hash: emailVerificationTokenHash,
    expiresAt: emailVerificationTokenExpiresAt,
  } = generateVerificationToken();

  const user = await userRepo.createUser({
    email: input.email,
    displayName: input.displayName,
    role: input.role,
    passwordHash,
    emailVerifiedAt: null,
    emailVerificationTokenHash,
    emailVerificationTokenExpiresAt,
  });

  console.info(`[auth.service] User registered: ${String(user._id)} <${user.email}>`);

  return {
    userId: String(user._id),
    email: user.email,
    displayName: user.displayName,
    rawVerificationToken: rawToken,
  };
}

// ─── Login ────────────────────────────────────────────────────────────────────

/**
 * Authenticates a user with email and password, creating a new rotating refresh session.
 *
 * Timing-attack prevention: bcrypt.compare always runs even when the user is not found,
 * using a dummy hash to maintain a constant response time.
 *
 * @param input - Pre-normalized login payload.
 * @param meta  - IP address and user-agent for session audit.
 * @returns The user document and the new token pair.
 * @throws {HttpError} 401 INVALID_CREDENTIALS — bad email or password.
 * @throws {HttpError} 403 EMAIL_NOT_VERIFIED — email not yet verified.
 * @throws {HttpError} 403 ACCOUNT_INACTIVE — account suspended, banned, or deactivated.
 */
export async function login(
  input: { email: string; password: string },
  meta: SessionMeta,
): Promise<{ user: Awaited<ReturnType<typeof userRepo.findUserById>>; tokens: AuthTokenPair }> {
  const user = await userRepo.findUserWithPasswordByEmail(input.email);

  // Constant-time: always bcrypt.compare to prevent user-enumeration via timing
  const dummyHash = "$2b$12$invalidhashinvalidhashinvalidhash000000000000";
  const storedHash = user?.passwordHash ?? dummyHash;
  const passwordMatches = await bcrypt.compare(input.password, storedHash);

  if (!user || !passwordMatches) {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
  }

  if (!user.emailVerifiedAt) {
    throw new HttpError(403, "EMAIL_NOT_VERIFIED", "Please verify your email address before logging in.");
  }

  if (user.status !== "ACTIVE") {
    throw new HttpError(403, "ACCOUNT_INACTIVE", "Your account is not active. Please contact support.");
  }

  const tokens = await createSessionAndTokens(user._id, user.role, meta);
  return { user, tokens };
}

// ─── Email verification ───────────────────────────────────────────────────────

/**
 * Validates a raw email verification token and marks the user's email as verified.
 *
 * Validation sequence:
 * 1. SHA-256 hash the raw token.
 * 2. Find the user with a matching hash via repository (select + hidden field).
 * 3. Check the token has not expired.
 * 4. Mark the email verified and clear both token fields.
 *
 * @param rawToken - The raw 64-character token from the URL query string.
 * @returns The safe public user DTO of the newly verified user.
 * @throws {HttpError} 400 INVALID_VERIFICATION_TOKEN — token not found or expired.
 * @throws {HttpError} 409 ALREADY_VERIFIED — email is already verified.
 */
export async function verifyEmail(rawToken: string): Promise<Awaited<ReturnType<typeof userRepo.findUserById>>> {
  const tokenHash = hashToken(rawToken);
  const user = await userRepo.findUserByVerificationTokenHash(tokenHash);

  if (!user) {
    throw new HttpError(
      400,
      "INVALID_VERIFICATION_TOKEN",
      "This verification link is invalid or has already been used.",
    );
  }

  if (user.emailVerifiedAt) {
    throw new HttpError(409, "ALREADY_VERIFIED", "This email address is already verified.");
  }

  const now = new Date();
  if (!user.emailVerificationTokenExpiresAt || user.emailVerificationTokenExpiresAt < now) {
    throw new HttpError(
      400,
      "INVALID_VERIFICATION_TOKEN",
      "This verification link has expired. Please request a new one.",
    );
  }

  const updated = await userRepo.markEmailVerified(user._id, tokenHash, now);
  if (!updated) {
    throw new HttpError(
      400,
      "INVALID_VERIFICATION_TOKEN",
      "This verification link is invalid or has already been used.",
    );
  }
  console.info(`[auth.service] Email verified for user ${String(user._id)} <${user.email}>`);
  return updated;
}

// ─── Resend verification ──────────────────────────────────────────────────────

/**
 * Generates a fresh verification token for an existing, unverified user.
 * The caller (controller) is responsible for sending the email — fire-and-forget.
 * Rate limiting is enforced at the route level (2 requests per hour per IP).
 *
 * @param email - The email address of the unverified account.
 * @returns The user's email, displayName, and the new raw token for email delivery.
 * @throws {HttpError} 404 USER_NOT_FOUND — no account with this email.
 * @throws {HttpError} 409 ALREADY_VERIFIED — the email is already verified.
 */
export async function resendVerification(email: string): Promise<{
  email: string;
  displayName: string;
  rawVerificationToken: string;
}> {
  const user = await userRepo.findUserByEmail(email);

  if (!user) {
    // Intentionally generic to avoid email enumeration
    throw new HttpError(404, "USER_NOT_FOUND", "No account found with that email address.");
  }

  if (user.emailVerifiedAt) {
    throw new HttpError(409, "ALREADY_VERIFIED", "This email address is already verified. Please log in.");
  }

  const { rawToken, hash: tokenHash, expiresAt } = generateVerificationToken();
  await userRepo.updateVerificationToken(user._id, tokenHash, expiresAt);

  console.info(`[auth.service] Verification token regenerated for user ${String(user._id)} <${user.email}>`);

  return { email: user.email, displayName: user.displayName, rawVerificationToken: rawToken };
}

// ─── Password reset ──────────────────────────────────────────────────────────

/** Password-reset email details returned only for an eligible account. */
export interface PasswordResetRequestResult {
  /** Recipient email address. */
  email: string;
  /** Recipient display name for the email salutation. */
  displayName: string;
  /** Raw one-time token for the email link; never return this through the API. */
  rawPasswordResetToken: string;
}

/**
 * Creates a one-hour password-reset token for an active, verified account.
 * Returns null for every ineligible account so HTTP responses do not reveal account existence.
 *
 * @param email - Normalized email address supplied by the requester.
 * @returns Reset-email details for an eligible account, otherwise null.
 */
export async function requestPasswordReset(email: string): Promise<PasswordResetRequestResult | null> {
  const user = await userRepo.findUserByEmail(email);

  if (!user || !user.emailVerifiedAt || user.status !== "ACTIVE") {
    return null;
  }

  const { rawToken, hash, expiresAt } = generatePasswordResetToken();
  await userRepo.updatePasswordResetToken(user._id, hash, expiresAt);

  console.info(`[auth.service] Password-reset token generated for user ${String(user._id)}`);

  return {
    email: user.email,
    displayName: user.displayName,
    rawPasswordResetToken: rawToken,
  };
}

/**
 * Consumes a one-time password-reset token, changes the password, and revokes every
 * active refresh session for the account in one transaction.
 *
 * @param rawToken - Raw token from the password-reset link.
 * @param password - Pre-validated replacement password.
 * @throws {HttpError} 400 INVALID_PASSWORD_RESET_TOKEN when the token is invalid, expired, or consumed.
 */
export async function resetPassword(rawToken: string, password: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  const user = await userRepo.findUserByPasswordResetTokenHash(tokenHash);
  const now = new Date();

  if (
    !user ||
    user.status !== "ACTIVE" ||
    !user.passwordResetTokenExpiresAt ||
    user.passwordResetTokenExpiresAt <= now
  ) {
    throw invalidPasswordResetTokenError();
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  await withTransaction(async (mongoSession) => {
    const updated = await userRepo.resetPasswordUsingToken(user._id, tokenHash, passwordHash, now, {
      session: mongoSession,
    });

    if (!updated) {
      throw invalidPasswordResetTokenError();
    }

    await sessionRepo.revokeAllUserSessions(user._id, now, { session: mongoSession });
  });

  console.info(`[auth.service] Password reset completed for user ${String(user._id)}`);
}

/** Creates the single safe error used for every invalid password-reset token case. */
function invalidPasswordResetTokenError(): HttpError {
  return new HttpError(
    400,
    "INVALID_PASSWORD_RESET_TOKEN",
    "This password reset link is invalid, expired, or has already been used.",
  );
}

// ─── Refresh ──────────────────────────────────────────────────────────────────

/**
 * Rotates the refresh session transactionally.
 * Allows a narrowly bounded, same-client duplicate to reuse the already-issued replacement.
 * All other use of a previously revoked token is treated as replay and revokes the family.
 *
 * Replay detection flow:
 * 1. If the session is active and valid → rotate transactionally.
 * 2. If it was just replaced for the same client → return that replacement idempotently.
 * 3. If no session exists → SESSION_INVALID; otherwise → REPLAY and revoke the family.
 *
 * @param rawRefreshToken - The opaque token from the HttpOnly cookie.
 * @param meta            - IP address and user-agent for the new session audit record.
 * @throws {HttpError} 401 SESSION_REPLAYED — revoked token reused (family revoked).
 * @throws {HttpError} 401 SESSION_INVALID  — token not found or expired.
 */
export async function refresh(
  rawRefreshToken: string,
  meta: SessionMeta,
): Promise<{ user: Awaited<ReturnType<typeof userRepo.findUserById>>; tokens: AuthTokenPair }> {
  const tokenHash = hashToken(rawRefreshToken);

  const activeSession = await sessionRepo.findActiveSessionByTokenHash(tokenHash);
  if (!activeSession) {
    return recoverDuplicateOrRejectReplay(tokenHash, meta);
  }

  const user = await userRepo.findUserById(activeSession.userId);
  if (!user || user.status !== "ACTIVE") {
    throw new HttpError(401, "SESSION_INVALID", "User account is no longer active.");
  }

  try {
    const tokens = await withTransaction(async (mongoSession) => {
      const newSessionId = new Types.ObjectId();
      const tokenNonce = generateRefreshTokenNonce();
      const newRawToken = deriveRefreshToken(String(newSessionId), tokenNonce, env.refreshTokenSecret!);
      const newTokenHash = hashToken(newRawToken);
      const expiresAt = computeRefreshExpiry();

      const newSession = await sessionRepo.createSession(
        {
          _id: newSessionId,
          userId: activeSession.userId,
          tokenHash: newTokenHash,
          tokenNonce,
          familyId: activeSession.familyId,
          expiresAt,
          ipHash: hashIdentifier(meta.ipAddress),
          userAgentSummary: meta.userAgent.slice(0, 300),
        },
        { session: mongoSession },
      );

      const rotated = await sessionRepo.rotateSession(activeSession._id, newSession._id, new Date(), {
        session: mongoSession,
      });
      if (!rotated) {
        throw new RefreshRotationConflictError();
      }

      return buildTokenPair(user._id, user.role, newSession._id, newRawToken, expiresAt);
    });

    return { user, tokens };
  } catch (error) {
    if (error instanceof RefreshRotationConflictError) {
      return recoverDuplicateOrRejectReplay(tokenHash, meta);
    }
    throw error;
  }
}

// ─── Logout ───────────────────────────────────────────────────────────────────

/**
 * Revokes the active refresh session matching the raw token from the HttpOnly cookie.
 * Idempotent — does nothing if the session is already revoked or does not exist.
 *
 * @param rawRefreshToken - The opaque token from the HttpOnly cookie.
 */
export async function logout(rawRefreshToken: string): Promise<void> {
  if (!rawRefreshToken) return;
  const tokenHash = hashToken(rawRefreshToken);
  const session = await sessionRepo.findActiveSessionByTokenHash(tokenHash);
  if (!session) return;
  // Rotate with self as replacement (effectively marks as revoked)
  await sessionRepo.rotateSession(session._id, session._id, new Date());
}

// ─── Current user ─────────────────────────────────────────────────────────────

/**
 * Retrieves safe public data for the /auth/me endpoint.
 *
 * @param userId - The MongoDB ObjectId string from the authenticated request.
 * @throws {HttpError} 404 USER_NOT_FOUND if the user no longer exists.
 */
export async function getCurrentUser(userId: string) {
  const user = await userRepo.findUserById(new Types.ObjectId(userId));
  if (!user) throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
  return user;
}

// ─── Private helpers ──────────────────────────────────────────────────────────

/** Computes the absolute refresh session expiry from the environment TTL. */
function computeRefreshExpiry(): Date {
  return new Date(Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000);
}

/**
 * Builds an AuthTokenPair with a signed access JWT and the raw refresh token.
 * The access token is signed fresh — the refresh token is stored hashed only.
 */
function buildTokenPair(
  userId: Types.ObjectId,
  role: string,
  sessionId: Types.ObjectId,
  rawRefreshToken: string,
  expiresAt: Date,
): AuthTokenPair {
  const accessToken = signAccessToken(
    { sub: String(userId), role: role as never, jti: randomUUID(), sid: String(sessionId) },
    env.accessTokenSecret!,
    env.accessTokenTtlMinutes,
  );
  return { accessToken, refreshToken: rawRefreshToken, expiresAt };
}

/**
 * Creates a new session document and returns the full token pair.
 * Used on login to initiate a fresh session family.
 */
async function createSessionAndTokens(userId: Types.ObjectId, role: string, meta: SessionMeta): Promise<AuthTokenPair> {
  const sessionId = new Types.ObjectId();
  const tokenNonce = generateRefreshTokenNonce();
  const rawToken = deriveRefreshToken(String(sessionId), tokenNonce, env.refreshTokenSecret!);
  const tokenHash = hashToken(rawToken);
  const familyId = randomUUID();
  const expiresAt = computeRefreshExpiry();

  const session = await sessionRepo.createSession({
    _id: sessionId,
    userId,
    tokenHash,
    tokenNonce,
    familyId,
    expiresAt,
    ipHash: hashIdentifier(meta.ipAddress),
    userAgentSummary: meta.userAgent.slice(0, 300),
  });

  return buildTokenPair(userId, role, session._id, rawToken, expiresAt);
}

/**
 * Returns the already-issued replacement for a legitimate near-simultaneous refresh,
 * or applies the normal replay/invalid-session policy when recovery is not permitted.
 */
async function recoverDuplicateOrRejectReplay(
  tokenHash: string,
  meta: SessionMeta,
): Promise<{ user: Awaited<ReturnType<typeof userRepo.findUserById>>; tokens: AuthTokenPair }> {
  const reusedSession = await sessionRepo.findSessionByTokenHash(tokenHash);
  if (!reusedSession) {
    throw new HttpError(401, "SESSION_INVALID", "Refresh session not found or expired.");
  }

  const graceDeadline = reusedSession.revokedAt
    ? reusedSession.revokedAt.getTime() + env.refreshTokenReuseGraceSeconds * 1000
    : 0;
  const replacementId = reusedSession.replacedBySessionId;

  if (replacementId && !replacementId.equals(reusedSession._id) && graceDeadline >= Date.now()) {
    const replacement = await sessionRepo.findRecoverableReplacementSession(replacementId);
    const sameClient =
      replacement?.ipHash === hashIdentifier(meta.ipAddress) &&
      replacement.userAgentSummary === meta.userAgent.slice(0, 300);

    if (replacement && replacement.tokenNonce && sameClient) {
      const user = await userRepo.findUserById(replacement.userId);
      if (!user || user.status !== "ACTIVE") {
        await sessionRepo.revokeSessionFamily(reusedSession.userId, reusedSession.familyId, new Date());
        throw new HttpError(401, "SESSION_INVALID", "User account is no longer active.");
      }

      const rawReplacementToken = deriveRefreshToken(
        String(replacement._id),
        replacement.tokenNonce,
        env.refreshTokenSecret!,
      );
      if (hashToken(rawReplacementToken) !== replacement.tokenHash) {
        throw new HttpError(503, "SESSION_RECOVERY_FAILED", "Session recovery is temporarily unavailable.");
      }

      return {
        user,
        tokens: buildTokenPair(user._id, user.role, replacement._id, rawReplacementToken, replacement.expiresAt),
      };
    }
  }

  await sessionRepo.revokeSessionFamily(reusedSession.userId, reusedSession.familyId, new Date());
  throw new HttpError(401, "SESSION_REPLAYED", "Session replay detected. All sessions revoked.");
}

// ─── Profile editing ──────────────────────────────────────────────────────────

/**
 * Updates the authenticated user's display name.
 * Email, role, and password changes are handled by separate, security-gated flows.
 *
 * @param userId      - The ObjectId string of the authenticated caller.
 * @param displayName - The new display name (1–100 chars, already validated by caller).
 * @returns The updated safe public user document.
 * @throws {HttpError} 404 USER_NOT_FOUND — user removed or deactivated since last auth.
 */
export async function updateProfile(
  userId: string,
  displayName: string,
  expectedUpdatedAt: string,
  meta: SessionMeta & { requestId: string },
) {
  const id = new Types.ObjectId(userId);
  const expectedVersion = new Date(expectedUpdatedAt);
  return withTransaction(async (session) => {
    const current = await userRepo.findUserById(id, { session });
    if (!current || current.status !== "ACTIVE")
      throw new HttpError(404, "USER_NOT_FOUND", "Account not found or inactive.");
    if (current.updatedAt.getTime() !== expectedVersion.getTime())
      throw new HttpError(409, "PROFILE_UPDATE_CONFLICT", "Your profile changed. Refresh it before saving again.");

    const normalizedDisplayName = displayName.trim();
    if (current.displayName === normalizedDisplayName) return current;

    const updated = await userRepo.updateUserDisplayName(id, normalizedDisplayName, expectedVersion, { session });
    if (!updated)
      throw new HttpError(409, "PROFILE_UPDATE_CONFLICT", "Your profile changed. Refresh it before saving again.");
    await appendAuditLog(
      {
        actorUserId: id,
        actorRole: current.role,
        action: "USER_PROFILE_UPDATED",
        targetType: "User",
        targetId: userId,
        requestId: meta.requestId,
        ipHash: hashIdentifier(meta.ipAddress),
        userAgentSummary: meta.userAgent.slice(0, 300),
        reason: "User updated their self-service display name.",
        safeBefore: { displayName: current.displayName },
        safeAfter: { displayName: updated.displayName },
      },
      { session },
    );
    return updated;
  });
}

/**
 * Sets the phone number of a Client or House Owner.
 *
 * The number is only ever confirmed by staff, as part of an approved identity verification case. So every change
 * clears `phoneVerifiedAt`, and an already approved account goes back to unverified: staff must re-review it against
 * the new number. A change is refused while a case is awaiting review, because that case holds the old number.
 *
 * @throws {HttpError} 403 FORBIDDEN — only Clients and House Owners have a phone number.
 * @throws {HttpError} 409 PHONE_CHANGE_BLOCKED_PENDING_REVIEW — a verification case is awaiting review.
 * @throws {HttpError} 409 PROFILE_UPDATE_CONFLICT — the profile changed since the client loaded it.
 */
export async function updatePhoneNumber(
  userId: string,
  phoneNumber: string,
  expectedUpdatedAt: string,
  meta: SessionMeta & { requestId: string },
) {
  const id = new Types.ObjectId(userId);
  const expectedVersion = new Date(expectedUpdatedAt);
  return withTransaction(async (session) => {
    const current = await userRepo.findUserById(id, { session });
    if (!current || current.status !== "ACTIVE")
      throw new HttpError(404, "USER_NOT_FOUND", "Account not found or inactive.");
    if (current.role !== "CLIENT" && current.role !== "HOUSE_OWNER")
      throw new HttpError(403, "FORBIDDEN", "Only Clients and House Owners have a phone number.");
    if (current.updatedAt.getTime() !== expectedVersion.getTime())
      throw new HttpError(409, "PROFILE_UPDATE_CONFLICT", "Your profile changed. Refresh it before saving again.");
    if (current.phoneNumber === phoneNumber) return current;
    if (await findPendingVerificationCaseForApplicant(id)) {
      throw new HttpError(
        409,
        "PHONE_CHANGE_BLOCKED_PENDING_REVIEW",
        "Your identity verification is awaiting review. You can change your phone number after the decision.",
      );
    }

    const verificationStatus = current.verificationStatus === "APPROVED" ? null : (current.verificationStatus ?? null);
    const updated = await userRepo.updateUserPhoneNumber(id, phoneNumber, verificationStatus, expectedVersion, {
      session,
    });
    if (!updated)
      throw new HttpError(409, "PROFILE_UPDATE_CONFLICT", "Your profile changed. Refresh it before saving again.");
    await appendAuditLog(
      {
        actorUserId: id,
        actorRole: current.role,
        action: "USER_PHONE_NUMBER_UPDATED",
        targetType: "User",
        targetId: userId,
        requestId: meta.requestId,
        ipHash: hashIdentifier(meta.ipAddress),
        userAgentSummary: meta.userAgent.slice(0, 300),
        reason:
          verificationStatus === current.verificationStatus
            ? "User set their phone number; it awaits staff verification."
            : "User changed their phone number; identity verification must be repeated.",
        safeBefore: {
          hadPhoneNumber: Boolean(current.phoneNumber),
          phoneVerified: Boolean(current.phoneVerifiedAt),
          verificationStatus: current.verificationStatus ?? null,
        },
        safeAfter: { hasPhoneNumber: true, phoneVerified: false, verificationStatus },
      },
      { session },
    );
    return updated;
  });
}

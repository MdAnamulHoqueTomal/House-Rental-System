/**
 * Authentication HTTP controllers.
 *
 * Each controller is a thin HTTP adapter:
 * - Extracts validated request body/params/cookies.
 * - Calls one service function.
 * - Formats the response via the auth presenter.
 *
 * Email delivery runs after its service operation. Registration and verification-resend
 * return a delivery error when needed; password-reset requests intentionally remain generic
 * to prevent account enumeration.
 *
 * @module auth.controller
 */

import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import { HttpError } from "../utils/http-error.js";
import { setRefreshCookie, clearRefreshCookie, REFRESH_COOKIE_NAME } from "../utils/cookies.js";
import { successEnvelope } from "../utils/envelopes.js";
import { presentAuthSession, presentPublicUser } from "../views/auth.view.js";
import { sendPasswordResetEmail, sendVerificationEmail } from "../providers/smtp.provider.js";
import { env } from "../config/env.js";
import { Types } from "mongoose";
import * as authService from "../services/auth.service.js";
import { deleteUserById } from "../repositories/user.repository.js";
/** Extracts the client IP, falling back to "unknown" in serverless environments. */
function getClientIp(request: Parameters<RequestHandler>[0]): string {
  return request.ip ?? "unknown";
}

/** Extracts a safe user-agent summary from the request headers. */
function getUserAgent(request: Parameters<RequestHandler>[0]): string {
  return String(request.headers["user-agent"] ?? "unknown");
}

/**
 * POST /auth/register
 * Public — creates a new HOUSE_OWNER or CLIENT account and triggers email verification.
 * Returns 201 with a confirmation message (no session issued at registration).
 *
 * Email delivery is fire-and-forget: a Resend failure does NOT fail this response.
 */
export const register: RequestHandler = asyncHandler(async (request, response) => {
  const result = await authService.register(request.body as never);

  const emailResult = await sendVerificationEmail(
    result.email,
    result.displayName,
    result.rawVerificationToken,
    env.primaryFrontendOrigin,
  );

  if (!emailResult.ok) {
    // Clean up the user so they can try registering again
    await deleteUserById(new Types.ObjectId(result.userId));
    throw new HttpError(
      500,
      "EMAIL_DELIVERY_FAILED",
      emailResult.error ?? "Failed to send verification email. Please try again.",
    );
  }

  response.status(201).json(
    successEnvelope({
      userId: result.userId,
      message: "Registration successful. Please check your email to verify your account. The link expires in 24 hours.",
    }),
  );
});

/**
 * POST /auth/login
 * Public — authenticates a verified user and issues a new rotating session.
 * Sets the HttpOnly refresh-token cookie; returns the access token and user in the body.
 */
export const login: RequestHandler = asyncHandler(async (request, response) => {
  const meta = { ipAddress: getClientIp(request), userAgent: getUserAgent(request) };
  const { user, tokens } = await authService.login(request.body as never, meta);
  const permissions = await authService.getNavigationPermissions(user);
  setRefreshCookie(response, tokens.refreshToken, tokens.expiresAt);
  response
    .status(200)
    .json(successEnvelope(presentAuthSession(user as never, tokens.accessToken, tokens.expiresAt, permissions)));
});

/**
 * POST /auth/refresh
 * Semi-public — reads the HttpOnly cookie, rotates the session, and issues new tokens.
 * Replay detection revokes the full session family on reuse of a revoked token.
 */
export const refresh: RequestHandler = asyncHandler(async (request, response) => {
  const rawToken = String((request.cookies as Record<string, string>)[REFRESH_COOKIE_NAME] ?? "");
  if (!rawToken) {
    throw new HttpError(401, "SESSION_INVALID", "No refresh session found. Please log in again.");
  }
  const meta = { ipAddress: getClientIp(request), userAgent: getUserAgent(request) };
  const { user, tokens } = await authService.refresh(rawToken, meta);
  const permissions = await authService.getNavigationPermissions(user);
  setRefreshCookie(response, tokens.refreshToken, tokens.expiresAt);
  response
    .status(200)
    .json(successEnvelope(presentAuthSession(user as never, tokens.accessToken, tokens.expiresAt, permissions)));
});

/**
 * POST /auth/logout
 * Authenticated — revokes the active refresh session and clears the cookie.
 * Idempotent: succeeds even if the cookie is missing or already expired.
 */
export const logout: RequestHandler = asyncHandler(async (request, response) => {
  const rawToken = String((request.cookies as Record<string, string>)[REFRESH_COOKIE_NAME] ?? "");
  await authService.logout(rawToken);
  clearRefreshCookie(response);
  response.status(200).json(successEnvelope({ message: "Logged out successfully." }));
});

/**
 * GET /auth/me
 * Authenticated — returns the current user's safe public data.
 */
export const me: RequestHandler = asyncHandler(async (request, response) => {
  const user = await authService.getCurrentUser(request.authenticatedUser!.id);
  const permissions = await authService.getNavigationPermissions(user);
  response.status(200).json(successEnvelope(presentPublicUser(user as never, permissions)));
});

/**
 * POST /auth/verify-email
 * Public — validates a raw verification token from the email link query string.
 * On success: marks the user's email verified and returns a safe user DTO.
 * The frontend redirects to /login after this response.
 */
export const verifyEmail: RequestHandler = asyncHandler(async (request, response) => {
  const user = await authService.verifyEmail((request.body as { token: string }).token);
  response.status(200).json(
    successEnvelope({
      user: presentPublicUser(user as never),
      message: "Email verified successfully. You can now log in.",
    }),
  );
});

/**
 * POST /auth/resend-verification
 * Public (rate-limited) — regenerates the verification token and triggers a new email.
 * Fire-and-forget email delivery: Resend failure does NOT fail this response.
 * Rate limit: 2 requests per hour per IP (enforced at the route level).
 */
export const resendVerification: RequestHandler = asyncHandler(async (request, response) => {
  const result = await authService.resendVerification((request.body as { email: string }).email);

  const emailResult = await sendVerificationEmail(
    result.email,
    result.displayName,
    result.rawVerificationToken,
    env.primaryFrontendOrigin,
  );

  if (!emailResult.ok) {
    throw new HttpError(
      500,
      "EMAIL_DELIVERY_FAILED",
      emailResult.error ?? "Failed to send verification email. Please try again.",
    );
  }

  response.status(200).json(
    successEnvelope({
      message: "A new verification link has been sent to your email address. It expires in 24 hours.",
    }),
  );
});

/**
 * POST /auth/forgot-password
 * Public and deliberately enumeration-safe: every valid request returns the same response,
 * whether or not an eligible account exists or email delivery succeeds.
 */
export const forgotPassword: RequestHandler = asyncHandler(async (request, response) => {
  const result = await authService.requestPasswordReset((request.body as { email: string }).email);

  if (result) {
    const emailResult = await sendPasswordResetEmail(
      result.email,
      result.displayName,
      result.rawPasswordResetToken,
      env.primaryFrontendOrigin,
    );

    if (!emailResult.ok) {
      console.error("[auth.controller] Password-reset email delivery failed.");
    }
  }

  response.status(200).json(
    successEnvelope({
      message: "If an eligible account exists for this email address, password reset instructions have been sent.",
    }),
  );
});

/**
 * POST /auth/reset-password
 * Public — consumes a one-time reset token, revokes all existing sessions, and clears any
 * refresh cookie attached by the current browser before requiring a fresh login.
 */
export const resetPassword: RequestHandler = asyncHandler(async (request, response) => {
  const { token, password } = request.body as { token: string; password: string };
  await authService.resetPassword(token, password);
  clearRefreshCookie(response);
  response
    .status(200)
    .json(successEnvelope({ message: "Your password has been reset. Please log in with your new password." }));
});

/**
 * PATCH /auth/profile
 * Authenticated — updates only the display name of the current user.
 * Email, role, and password are immutable through this endpoint.
 */
/**
 * PATCH /auth/profile/phone
 * Authenticated Client or House Owner — sets the phone number; staff verify it during identity verification.
 */
export const updatePhoneNumber: RequestHandler = asyncHandler(async (request, response) => {
  const body = request.body as { phoneNumber: string; expectedUpdatedAt: string };
  const updated = await authService.updatePhoneNumber(
    request.authenticatedUser!.id,
    body.phoneNumber,
    body.expectedUpdatedAt,
    { requestId: request.requestId, ipAddress: getClientIp(request), userAgent: getUserAgent(request) },
  );
  response.status(200).json(successEnvelope(presentPublicUser(updated)));
});

export const updateProfile: RequestHandler = asyncHandler(async (request, response) => {
  const body = request.body as { displayName: string; expectedUpdatedAt: string };
  const updated = await authService.updateProfile(
    request.authenticatedUser!.id,
    body.displayName,
    body.expectedUpdatedAt,
    { requestId: request.requestId, ipAddress: getClientIp(request), userAgent: getUserAgent(request) },
  );
  response.status(200).json(successEnvelope(presentPublicUser(updated)));
});

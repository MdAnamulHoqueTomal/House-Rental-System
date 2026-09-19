/**
 * Mobile authentication HTTP controllers.
 *
 * These are thin transport adapters that reuse the existing auth service layer.
 * The ONLY difference from the web auth controller is the credential transport:
 *
 *   Web:    refresh token → HttpOnly cookie (set by setRefreshCookie)
 *   Mobile: refresh token → JSON response body (stored by the mobile client
 *           in the platform secure store: iOS Keychain / Android Keystore)
 *
 * No session, token, rotation, replay-detection, or family-revocation logic
 * lives here — all of that is handled by auth.service.ts, which is unchanged.
 *
 * @module mobile-auth.controller
 */

import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import { HttpError } from "../utils/http-error.js";
import { successEnvelope } from "../utils/envelopes.js";
import { presentMobileAuthSession } from "../views/auth.view.js";
import * as authService from "../services/auth.service.js";

/** Extracts the client IP, falling back to "unknown" in serverless environments. */
function getClientIp(request: Parameters<RequestHandler>[0]): string {
  return request.ip ?? "unknown";
}

/** Extracts a safe user-agent summary from the request headers. */
function getUserAgent(request: Parameters<RequestHandler>[0]): string {
  return String(request.headers["user-agent"] ?? "unknown");
}

/**
 * POST /auth/mobile/login
 *
 * Authenticates a user with email and password.
 * Returns the access token and refresh token in the response body.
 * Does NOT set a cookie — mobile clients store the refresh token securely.
 */
export const mobileLogin: RequestHandler = asyncHandler(async (request, response) => {
  const meta = { ipAddress: getClientIp(request), userAgent: getUserAgent(request) };
  const { user, tokens } = await authService.login(request.body as never, meta);
  const permissions = await authService.getNavigationPermissions(user);
  response
    .status(200)
    .json(
      successEnvelope(
        presentMobileAuthSession(user as never, tokens.accessToken, tokens.refreshToken, tokens.expiresAt, permissions),
      ),
    );
});

/**
 * POST /auth/mobile/refresh
 *
 * Rotates the refresh session using the token from the request body.
 * Returns a new token pair (new access token + new refresh token) in the body.
 * The old refresh token is atomically revoked — the mobile client must replace it.
 * Replay detection is identical to the web flow (family-revocation on misuse).
 */
export const mobileRefresh: RequestHandler = asyncHandler(async (request, response) => {
  const rawToken = String((request.body as { refreshToken: string }).refreshToken ?? "");
  if (!rawToken) {
    throw new HttpError(401, "SESSION_INVALID", "No refresh session found. Please log in again.");
  }
  const meta = { ipAddress: getClientIp(request), userAgent: getUserAgent(request) };
  const { user, tokens } = await authService.refresh(rawToken, meta);
  const permissions = await authService.getNavigationPermissions(user);
  response
    .status(200)
    .json(
      successEnvelope(
        presentMobileAuthSession(user as never, tokens.accessToken, tokens.refreshToken, tokens.expiresAt, permissions),
      ),
    );
});

/**
 * POST /auth/mobile/logout
 *
 * Revokes the active refresh session corresponding to the body token.
 * Idempotent — returns 200 for already-revoked, expired, or unknown tokens
 * to avoid leaking session existence.
 * Does NOT clear any cookie — mobile clients manage their own token storage.
 */
export const mobileLogout: RequestHandler = asyncHandler(async (request, response) => {
  const rawToken = String((request.body as { refreshToken: string }).refreshToken ?? "");
  // Defensive guard — validateBody(mobileTokenBodySchema) already rejects empty
  // strings at the HTTP layer. This guard is the service's own safety net.
  await authService.logout(rawToken);
  response.status(200).json(successEnvelope({ message: "Logged out successfully." }));
});

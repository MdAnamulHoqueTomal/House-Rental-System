import type { Response } from "express";

import { env } from "../config/env.js";

/** The name of the HttpOnly refresh-token cookie. */
export const REFRESH_COOKIE_NAME = "refreshToken" as const;

/**
 * The path that scopes the refresh cookie strictly to auth routes.
 * The browser will only send the cookie to /api/v1/auth/* — no other route sees it.
 */
const REFRESH_COOKIE_PATH = "/api/v1/auth" as const;

/**
 * Sets the HttpOnly rotating refresh-token cookie on the response.
 *
 * Cookie options follow the PROJECT_PLAN.md specification exactly:
 * - `httpOnly: true` — never accessible to JavaScript
 * - `secure: true` — HTTPS-only in production
 * - `sameSite: "lax"` — prevents CSRF cross-site POST; allows same-site navigation
 * - `path: "/api/v1/auth"` — host-only, no Domain attribute
 *
 * @param response  - The Express response object.
 * @param token     - The raw opaque refresh token (unhashed).
 * @param expiresAt - The absolute expiry date of the refresh session.
 */
export function setRefreshCookie(response: Response, token: string, expiresAt: Date): void {
  response.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.nodeEnv === "production",
    sameSite: "lax",
    path: REFRESH_COOKIE_PATH,
    expires: expiresAt,
  });
}

/**
 * Clears the refresh-token cookie by setting it with an expired timestamp.
 * Must use the same path attribute to ensure the browser removes the correct cookie.
 *
 * @param response - The Express response object.
 */
export function clearRefreshCookie(response: Response): void {
  response.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.nodeEnv === "production",
    sameSite: "lax",
    path: REFRESH_COOKIE_PATH,
  });
}

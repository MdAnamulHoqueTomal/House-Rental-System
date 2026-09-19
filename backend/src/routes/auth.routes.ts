/**
 * Authentication routes — mounted at /api/v1/auth
 *
 * Middleware order on every auth route:
 *   requireOrigin → rateLimitMiddleware → validateBody? → controller
 *
 * Rate limits (per IP, durable MongoDB bucket):
 *   - register:             10 / 15 min
 *   - login:                10 / 15 min
 *   - refresh:              30 / 15 min (allows legitimate silent refresh bursts)
 *   - verify-email:         10 / 1 hour (abuse protection for token submission)
 *   - resend-verification:   2 / 1 hour (strict limit — prevents email bombing)
 *
 * @module auth.routes
 */

import { Router } from "express";

import { mobileAuthRouter } from "./mobile-auth.routes.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireBrowserOrigin, requireOrigin } from "../middleware/require-origin.js";
import { rateLimitMiddleware } from "../middleware/rate-limit.js";
import { validateBody } from "../middleware/validate.js";
import {
  loginSchema,
  forgotPasswordSchema,
  registerSchema,
  resetPasswordSchema,
  resendVerificationSchema,
  updatePhoneNumberSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from "../validators/auth.validator.js";
import {
  login,
  forgotPassword,
  logout,
  me,
  refresh,
  register,
  resendVerification,
  resetPassword,
  updatePhoneNumber,
  updateProfile,
  verifyEmail,
} from "../controllers/auth.controller.js";

export const authRouter = Router();

/** POST /auth/register — 10 attempts per 15 minutes per IP */
authRouter.post(
  "/register",
  requireOrigin,
  rateLimitMiddleware("auth:register", 10, 15 * 60 * 1000),
  validateBody(registerSchema),
  register,
);

/**
 * POST /auth/login — 10 attempts per 15 minutes per IP.
 * Uses shared "auth:credential" bucket with /auth/mobile/login to prevent
 * cross-endpoint brute-force multiplication from the same IP.
 */
authRouter.post(
  "/login",
  requireOrigin,
  rateLimitMiddleware("auth:credential", 10, 15 * 60 * 1000),
  validateBody(loginSchema),
  login,
);

/** POST /auth/forgot-password — 3 attempts per hour per IP; response is enumeration-safe. */
authRouter.post(
  "/forgot-password",
  requireOrigin,
  rateLimitMiddleware("auth:forgot-password", 3, 60 * 60 * 1000),
  validateBody(forgotPasswordSchema),
  forgotPassword,
);

/** POST /auth/reset-password — 5 attempts per 15 minutes per IP. */
authRouter.post(
  "/reset-password",
  requireOrigin,
  rateLimitMiddleware("auth:reset-password", 5, 15 * 60 * 1000),
  validateBody(resetPasswordSchema),
  resetPassword,
);

/** POST /auth/refresh — 30 attempts per 15 minutes (allows legitimate silent refresh) */
authRouter.post("/refresh", requireOrigin, rateLimitMiddleware("auth:refresh", 30, 15 * 60 * 1000), refresh);

/** POST /auth/logout — authenticated; revokes session and clears cookie */
authRouter.post("/logout", requireOrigin, authenticate, logout);

/** GET /auth/me — returns the current authenticated user's safe public data */
authRouter.get("/me", authenticate, me);

/**
 * PATCH /auth/profile — 10 updates per hour per IP.
 * Only displayName may be changed; email and password require dedicated flows.
 */
// requireBrowserOrigin: profile update uses Bearer auth only (no cookie);
// mobile users need to update their display name.
authRouter.patch(
  "/profile",
  requireBrowserOrigin,
  authenticate,
  rateLimitMiddleware("auth:profile-update", 10, 60 * 60 * 1000),
  validateBody(updateProfileSchema),
  updateProfile,
);

authRouter.patch(
  "/profile/phone",
  requireBrowserOrigin,
  authenticate,
  rateLimitMiddleware("auth:phone-update", 10, 60 * 60 * 1000),
  validateBody(updatePhoneNumberSchema),
  updatePhoneNumber,
);

/**
 * POST /auth/verify-email
 * Public — validates the token from the email link and marks the email verified.
 * Rate-limited to 10 per hour to prevent brute-force token guessing.
 */
authRouter.post(
  "/verify-email",
  requireOrigin,
  rateLimitMiddleware("auth:verify-email", 10, 60 * 60 * 1000),
  validateBody(verifyEmailSchema),
  verifyEmail,
);

/**
 * POST /auth/resend-verification
 * Public — regenerates and resends the verification email.
 * Strict rate limit: 2 per hour per IP to prevent email bombing.
 */
authRouter.post(
  "/resend-verification",
  requireOrigin,
  rateLimitMiddleware("auth:resend-verification", 2, 60 * 60 * 1000),
  validateBody(resendVerificationSchema),
  resendVerification,
);

/** Mobile authentication endpoints — body-based token transport */
authRouter.use("/mobile", mobileAuthRouter);

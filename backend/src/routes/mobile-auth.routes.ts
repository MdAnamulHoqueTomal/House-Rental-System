/**
 * Mobile authentication routes — mounted at /api/v1/auth/mobile
 *
 * These endpoints use body-based token transport instead of HttpOnly cookies.
 * No Origin guard is applied — mobile clients do not send an Origin header.
 * Authentication is achieved through the opaque refresh token in the request body.
 *
 * Rate limits (per IP, durable MongoDB bucket — shared where applicable):
 *   - mobile:login   — "auth:credential" (shared with /auth/login, 10 / 15 min)
 *   - mobile:refresh — "auth:mobile:refresh" (30 / 15 min)
 *   - mobile:logout  — "auth:mobile:logout"  (30 / 15 min)
 *
 * @module mobile-auth.routes
 */

import { Router } from "express";

import { mobileLogin, mobileLogout, mobileRefresh } from "../controllers/mobile-auth.controller.js";
import { rateLimitMiddleware } from "../middleware/rate-limit.js";
import { validateBody } from "../middleware/validate.js";
import { mobileLoginSchema, mobileTokenBodySchema } from "../validators/mobile-auth.validator.js";

export const mobileAuthRouter = Router();

/**
 * POST /auth/mobile/login
 * Public — authenticates with email and password; returns tokens in body.
 *
 * Rate limit: shared "auth:credential" bucket with /auth/login (10 / 15 min per IP).
 * An attacker cannot multiply credential attempts by switching between endpoints.
 */
mobileAuthRouter.post(
  "/login",
  rateLimitMiddleware("auth:credential", 10, 15 * 60 * 1000),
  validateBody(mobileLoginSchema),
  mobileLogin,
);

/**
 * POST /auth/mobile/refresh
 * Semi-public — rotates the session; accepts and returns tokens in body.
 * Rate limit: 30 / 15 min per IP (matches web refresh).
 */
mobileAuthRouter.post(
  "/refresh",
  rateLimitMiddleware("auth:mobile:refresh", 30, 15 * 60 * 1000),
  validateBody(mobileTokenBodySchema),
  mobileRefresh,
);

/**
 * POST /auth/mobile/logout
 * Semi-public — revokes the session corresponding to the body token.
 * Idempotent; does not leak session existence.
 * Rate limit: 30 / 15 min per IP.
 */
mobileAuthRouter.post(
  "/logout",
  rateLimitMiddleware("auth:mobile:logout", 30, 15 * 60 * 1000),
  validateBody(mobileTokenBodySchema),
  mobileLogout,
);

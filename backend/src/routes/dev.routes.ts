import { Router } from "express";

import { env } from "../config/env.js";
import * as devController from "../controllers/dev.controller.js";

/**
 * Development-only convenience routes.
 *
 * These routes are ONLY registered when NODE_ENV !== "production".
 * They are never available in production builds.
 *
 * Available endpoints:
 * - POST /api/v1/dev/verify-email — manually sets emailVerifiedAt for a given email
 *
 * @module dev.routes
 */
export const devRouter = Router();

if (env.nodeEnv !== "production") {
  /**
   * POST /dev/verify-email
   * Body: { email: string }
   * Manually marks an email address as verified — for local development only.
   * Simulates the Phase 7 email verification click-through.
   */
  devRouter.post("/verify-email", devController.verifyEmail);
}

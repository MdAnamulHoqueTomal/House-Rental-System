import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import * as devService from "../services/dev.service.js";

/**
 * Development-only controller handlers.
 *
 * These handlers are ONLY wired up when NODE_ENV !== "production".
 * They must never contain business logic — all work is delegated to dev.service.
 *
 * @module dev.controller
 */

/**
 * POST /dev/verify-email
 * Body: { email: string }
 * Manually marks an email address as verified — for local development only.
 */
export const verifyEmail: RequestHandler = asyncHandler(async (request, response) => {
  const { email } = request.body as { email?: string };

  if (!email) {
    response.status(400).json({ error: "email is required" });
    return;
  }

  const result = await devService.devVerifyEmail(email);

  if (!result) {
    response.status(404).json({ error: "User not found" });
    return;
  }

  response.json({
    message: `✅ ${result.email} is now verified (dev only)`,
    emailVerifiedAt: result.emailVerifiedAt,
  });
});

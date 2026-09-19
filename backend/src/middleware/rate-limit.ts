import type { RequestHandler } from "express";

import { HttpError } from "../utils/http-error.js";
import { hashIdentifier } from "../utils/crypto.js";
import { incrementRateLimitBucket } from "../repositories/rate-limit.repository.js";

/**
 * Creates a durable MongoDB-backed rate-limiter middleware.
 *
 * Each request increments a fixed-window counter bucket keyed by `SHA-256(clientIp + action)`.
 * Buckets are isolated per action so auth and refresh limits never interfere.
 * The TTL index on `RateLimitBucket.expiresAt` automatically cleans up stale buckets.
 *
 * Rate limiting correctness never depends on function-instance memory — the
 * MongoDB record is the single source of truth (required for serverless / Vercel).
 *
 * @param action    - Namespaced action string (e.g. "auth:login", "auth:register").
 * @param max       - Maximum allowed requests per window.
 * @param windowMs  - Fixed window duration in milliseconds.
 * @param failureMode - Whether an unavailable limiter rejects or permits the request.
 * @returns Express middleware that returns 429 when the limit is exceeded.
 */
export function rateLimitMiddleware(
  action: string,
  max: number,
  windowMs: number,
  failureMode: "closed" | "open" = "closed",
): RequestHandler {
  if (!Number.isSafeInteger(max) || max < 1 || !Number.isSafeInteger(windowMs) || windowMs < 1) {
    throw new Error("Rate-limit maximum and window must be positive integers.");
  }

  return async (request, response, next) => {
    try {
      const ip = request.ip ?? "unknown";
      const key = hashIdentifier(`${ip}:${action}`);
      const now = new Date();
      const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
      const expiresAt = new Date(windowStart.getTime() + windowMs);

      const bucket = await incrementRateLimitBucket({ hashedKey: key, action, windowStart, expiresAt });

      const count = bucket?.count ?? 1;
      const retryAfterSeconds = Math.max(1, Math.ceil((expiresAt.getTime() - now.getTime()) / 1000));

      response.setHeader("X-RateLimit-Limit", String(max));
      response.setHeader("X-RateLimit-Remaining", String(Math.max(0, max - count)));
      response.setHeader("X-RateLimit-Reset", String(Math.ceil(expiresAt.getTime() / 1000)));

      if (count > max) {
        response.setHeader("Retry-After", String(retryAfterSeconds));
        next(new HttpError(429, "RATE_LIMIT_EXCEEDED", "Too many requests. Please try again later."));
        return;
      }

      next();
    } catch (error) {
      // Authentication and upload-signing boundaries must not become bypassable when Mongo is degraded.
      console.error(
        JSON.stringify({
          errorName: error instanceof Error ? error.name : "UnknownError",
          level: "error",
          message: "rate_limit.bucket_update_failed",
          timestamp: new Date().toISOString(),
        }),
      );
      if (failureMode === "open") {
        next();
        return;
      }
      next(new HttpError(503, "RATE_LIMIT_UNAVAILABLE", "Request protection is temporarily unavailable."));
    }
  };
}

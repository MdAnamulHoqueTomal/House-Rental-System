import type { RequestHandler } from "express";

import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";

/**
 * Validates that the request `Origin` header is present and belongs to an
 * allowlisted frontend origin defined in `FRONTEND_ORIGINS`.
 *
 * Applied to `register`, `login`, `refresh`, and `logout` routes.
 * In development (`NODE_ENV !== "production"`), a missing Origin is allowed
 * to support direct API clients and testing tools.
 *
 * @throws {HttpError} 403 FORBIDDEN_ORIGIN when Origin is untrusted in production.
 */
export const requireOrigin: RequestHandler = (request, _response, next) => {
  const origin = request.headers.origin;

  if (!origin) {
    // Allow missing Origin in non-production (e.g., Supertest, Postman)
    if (env.nodeEnv === "production") {
      next(new HttpError(403, "FORBIDDEN_ORIGIN", "Request origin is required."));
      return;
    }
    next();
    return;
  }

  if (!env.frontendOrigins.has(origin)) {
    next(new HttpError(403, "FORBIDDEN_ORIGIN", "Request origin is not allowed."));
    return;
  }

  next();
};

/**
 * Validates the request `Origin` header when present; permits requests with no Origin header.
 *
 * Applied to Bearer-authenticated API mutation routes where native mobile clients
 * legitimately need access (e.g., property mutations, visit requests, uploads).
 *
 * Behavior:
 *   Origin present and trusted  → continue
 *   Origin present, not trusted → 403 FORBIDDEN_ORIGIN (all environments)
 *   Origin absent               → continue (native mobile client or same-origin nav)
 *
 * DO NOT use this guard on:
 *   - Cookie-based session endpoints (login, refresh, logout) — use requireOrigin
 *   - Routes that read or write the HttpOnly refresh cookie
 *   - Privileged admin/staff operations that are intentionally web-only
 *
 * CSRF safety: routes protected by this guard must be authenticated via Bearer JWT
 * only, not by the HttpOnly cookie. A cross-site attacker cannot forge a Bearer
 * token — the browser never auto-attaches it. Therefore CSRF via absent Origin
 * cannot succeed even if an attacker omits the header.
 *
 * Missing Origin NEVER grants authentication, authorization, or ownership.
 * All downstream authenticate/requirePermission/service-layer checks apply in full.
 *
 * @throws {HttpError} 403 FORBIDDEN_ORIGIN when a present Origin is not trusted.
 */
export const requireBrowserOrigin: RequestHandler = (request, _response, next) => {
  const origin = request.headers.origin;

  if (!origin) {
    // No Origin header → native mobile client or same-origin browser navigation.
    // Not a CSRF candidate because Bearer auth is required downstream.
    next();
    return;
  }

  if (!env.frontendOrigins.has(origin)) {
    next(new HttpError(403, "FORBIDDEN_ORIGIN", "Request origin is not allowed."));
    return;
  }

  next();
};

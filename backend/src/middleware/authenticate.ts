import type { RequestHandler } from "express";
import { Types } from "mongoose";

import type { AuthenticatedUser } from "../types/express.js";
import { PlatformControlModel } from "../models/PlatformControl.js";
import { listActiveAdminPermissions } from "../repositories/admin-permission.repository.js";
import { findUserById } from "../repositories/user.repository.js";
import { findActiveSessionById } from "../repositories/session.repository.js";
import { HttpError } from "../utils/http-error.js";
import { verifyAccessToken } from "../utils/tokens.js";
import { env } from "../config/env.js";

/**
 * Verifies the bearer access JWT and loads live user state from MongoDB.
 * Returns `null` for every rejection condition instead of throwing, so both the
 * fail-closed `authenticate` middleware and the fail-open `attemptAuthenticate`
 * middleware can share one source of truth without drifting.
 *
 * This NEVER trusts stale role or status claims from the JWT payload.
 * It always fetches the current User document and permission grants from the database.
 *
 * Returns `null` for:
 * - Missing or malformed Authorization header (not a Bearer token)
 * - Invalid, expired, or tampered JWT
 * - User not found in the database
 * - User status is not "ACTIVE" (suspended, banned, or deactivated)
 * - For SUPER_ADMIN role: userId does not match PlatformControl.superAdminUserId
 */
async function loadAuthenticatedUser(authHeader: string | undefined): Promise<AuthenticatedUser | null> {
  if (!authHeader?.startsWith("Bearer ")) return null;

  const token = authHeader.slice(7);
  let payload;
  try {
    payload = verifyAccessToken(token, env.accessTokenSecret!);
  } catch {
    return null;
  }

  const userId = new Types.ObjectId(String(payload.sub));
  const user = await findUserById(userId);

  if (!user) return null;
  if (user.status !== "ACTIVE") return null;

  // These live authorization records are independent after user validation, so load them concurrently.
  const [control, permissionGrants, accessSession] = await Promise.all([
    user.role === "SUPER_ADMIN" ? PlatformControlModel.findById("platform-control").lean().exec() : null,
    user.role === "ADMIN" ? listActiveAdminPermissions(userId) : [],
    payload.sid && Types.ObjectId.isValid(payload.sid)
      ? findActiveSessionById(new Types.ObjectId(payload.sid), userId)
      : null,
  ]);

  const isSuperAdmin = user.role === "SUPER_ADMIN" && control?.superAdminUserId.toString() === String(userId);
  if (user.role === "SUPER_ADMIN" && !isSuperAdmin) return null;
  const permissions = permissionGrants.map((grant) => grant.permission);

  return {
    id: String(user._id),
    role: user.role,
    status: user.status,
    isSuperAdmin,
    permissions,
    ...(accessSession
      ? {
          sessionId: String(accessSession._id),
        }
      : {}),
  };
}

/**
 * Verifies the bearer access JWT and loads live user state from MongoDB.
 * On success, populates `request.authenticatedUser` with live database state.
 *
 * @throws {HttpError} 401 UNAUTHORIZED for all rejection conditions — see {@link loadAuthenticatedUser}.
 */
export const authenticate: RequestHandler = async (request, _response, next) => {
  try {
    const authenticatedUser = await loadAuthenticatedUser(request.headers.authorization);
    if (!authenticatedUser) {
      throw new HttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    request.authenticatedUser = authenticatedUser;
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Resolves the requester's identity when a valid bearer token is present, but never rejects
 * an anonymous or invalid-token request. Used only on public endpoints that adapt their
 * response (or side effects, such as privacy-minimal view counting) to the caller's identity
 * without requiring authentication.
 */
export const attemptAuthenticate: RequestHandler = async (request, _response, next) => {
  try {
    const authenticatedUser = await loadAuthenticatedUser(request.headers.authorization);
    if (authenticatedUser) request.authenticatedUser = authenticatedUser;
    next();
  } catch {
    // A public endpoint must never fail because optional identity resolution errored.
    next();
  }
};

/** Requires the database-confirmed singleton Super Admin. */
export const requireSuperAdmin: RequestHandler = (request, _response, next) => {
  if (!request.authenticatedUser) {
    next(new HttpError(401, "UNAUTHORIZED", "Authentication required."));
    return;
  }
  if (!request.authenticatedUser.isSuperAdmin) {
    next(new HttpError(403, "FORBIDDEN", "Super Admin access required."));
    return;
  }
  next();
};

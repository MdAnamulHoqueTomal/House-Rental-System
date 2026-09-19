import type { RequestHandler } from "express";

import type { AdminPermission } from "@rental/contracts";
import { HttpError } from "../utils/http-error.js";

/**
 * Requires the authenticated user to hold at least one of the specified Admin permission grants.
 *
 * Authorization matrix:
 * - `SUPER_ADMIN` always passes (bypasses permission checks as platform authority).
 * - `ADMIN` passes only when their current, DB-loaded permission set contains
 *   at least one of the required permissions.
 * - All other roles receive 403 FORBIDDEN.
 *
 * Use `404 NOT_FOUND` (not 403) when revealing the resource's existence would
 * harm enumeration security for owned resources — handle that in the service layer.
 *
 * @param permissions - One or more AdminPermission codes, any of which satisfies the guard.
 * @returns Express middleware that enforces the permission check.
 *
 * @example
 * router.post("/review", authenticate, requirePermission("LISTING_MANAGEMENT"), asyncHandler(review));
 */
export function requirePermission(...permissions: AdminPermission[]): RequestHandler {
  return (request, _response, next) => {
    const user = request.authenticatedUser;

    if (!user) {
      next(new HttpError(401, "UNAUTHORIZED", "Authentication required."));
      return;
    }

    // Super Admin has platform-wide authority
    if (user.isSuperAdmin) {
      next();
      return;
    }

    if (user.role !== "ADMIN") {
      next(new HttpError(403, "FORBIDDEN", "Insufficient privileges for this operation."));
      return;
    }

    const hasPermission = permissions.some((p) => user.permissions.includes(p));
    if (!hasPermission) {
      next(new HttpError(403, "FORBIDDEN", "You do not have permission to perform this action."));
      return;
    }

    next();
  };
}

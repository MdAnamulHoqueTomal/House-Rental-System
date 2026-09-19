import type { AdminPermission, UserRole, UserStatus } from "@rental/contracts";

/**
 * The shape of the authenticated principal attached to every protected request.
 * Populated by the `authenticate` middleware after verifying the access JWT
 * and loading live user state from MongoDB.
 *
 * NEVER derive authorization decisions from the JWT payload alone —
 * always use the values on `request.authenticatedUser` which are loaded
 * from the database on every request.
 */
export interface AuthenticatedUser {
  /** MongoDB ObjectId serialized as a string. */
  id: string;
  /** Current role loaded from the User document — never from the JWT alone. */
  role: UserRole;
  /** Current account status loaded from the User document. */
  status: UserStatus;
  /**
   * True only when this user's ID matches PlatformControl.superAdminUserId.
   * Verified on every request against the singleton PlatformControl record.
   */
  isSuperAdmin: boolean;
  /**
   * Active permission grants loaded from AdminPermissionGrant.
   * Empty array for non-Admin roles. Never cached between requests.
   */
  permissions: AdminPermission[];
  /** Active refresh-session record linked to the access token. */
  sessionId?: string;
}

declare global {
  namespace Express {
    interface Request {
      /** Set by `requestId` middleware — present on every request. */
      requestId: string;
      /** Set by `authenticate` middleware — present only on protected routes. */
      authenticatedUser?: AuthenticatedUser;
    }
  }
}

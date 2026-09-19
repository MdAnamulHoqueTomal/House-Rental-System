import { Navigate } from "react-router-dom";

import type { UserRole } from "@rental/contracts";
import { useAuthContext } from "../app/AuthContext";

/** Props for the RoleRoute guard component. */
interface RoleRouteProps {
  /** The roles that are permitted to view the child content. */
  roles: UserRole[];
  /** The content to render when the user has an allowed role. */
  children: React.ReactNode;
}

/**
 * Role-based access guard for authenticated pages.
 *
 * Renders `children` only when the currently authenticated user holds one of
 * the permitted roles. If the role check fails:
 * - Unauthenticated users are redirected to `/login`.
 * - Authenticated users with an insufficient role are redirected to `/` (home).
 *
 * The backend remains the authoritative access control layer — this guard
 * provides UX polish only.
 *
 * @param props.roles    - One or more roles that may access this content.
 * @param props.children - The route content to render on success.
 *
 * @example
 * <RoleRoute roles={["HOUSE_OWNER"]}>
 *   <MyPropertiesPage />
 * </RoleRoute>
 */
export function RoleRoute({ roles, children }: RoleRouteProps) {
  const { user } = useAuthContext();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!roles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

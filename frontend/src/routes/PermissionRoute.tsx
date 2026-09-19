import type { AdminPermission } from "@rental/contracts";
import { Navigate } from "react-router-dom";

import { useAuthContext } from "../app/AuthContext";

/** UX guard for one Admin capability; backend permission middleware remains authoritative. */
export function PermissionRoute({
  permission,
  children,
}: {
  permission: AdminPermission | AdminPermission[];
  children: React.ReactNode;
}) {
  const { user } = useAuthContext();

  if (!user) return <Navigate to="/login" replace />;
  if (user.role === "SUPER_ADMIN") return <>{children}</>;
  const required = Array.isArray(permission) ? permission : [permission];
  if (user.role !== "ADMIN" || !required.some((candidate) => user.permissions.includes(candidate))) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

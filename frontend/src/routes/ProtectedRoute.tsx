import { Navigate, Outlet } from "react-router-dom";

import { useAuthContext } from "../app/AuthContext";
import { LoadingIndicator } from "../views/components/shared/AsyncFeedback";

/**
 * Route guard for authenticated pages.
 *
 * Behaviour:
 * - While the initial silent refresh is in progress, renders a full-page loading spinner
 *   in the brand colour palette to avoid a flash of the login page.
 * - Once initialization is complete, unauthenticated users are redirected to `/login`.
 * - Authenticated users see the child routes via `<Outlet />`.
 *
 * Usage in router:
 * ```tsx
 * { element: <ProtectedRoute />, children: [...protected routes] }
 * ```
 */
export function ProtectedRoute() {
  const { user, isInitializing } = useAuthContext();

  if (isInitializing) {
    return (
      <div className="min-h-screen bg-[var(--color-bg)]">
        <LoadingIndicator label="Restoring your secure session…" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}

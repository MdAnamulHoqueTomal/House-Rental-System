import { Navigate, Outlet } from "react-router-dom";

import { useAuthContext } from "../app/AuthContext";
import { LoadingIndicator } from "../views/components/shared/AsyncFeedback";

/**
 * Route guard for guest-only pages (e.g., login, register).
 *
 * Behaviour:
 * - While the initial silent refresh is in progress, renders a full-page loading spinner.
 * - Once initialization is complete, authenticated users are redirected to `/dashboard`.
 * - Unauthenticated users see the child routes via `<Outlet />`.
 *
 * Usage in router:
 * ```tsx
 * { element: <GuestRoute />, children: [...guest routes] }
 * ```
 */
export function GuestRoute() {
  const { user, isInitializing } = useAuthContext();

  if (isInitializing) {
    return (
      <div className="min-h-screen bg-[var(--color-bg)]">
        <LoadingIndicator label="Checking your session…" />
      </div>
    );
  }

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}

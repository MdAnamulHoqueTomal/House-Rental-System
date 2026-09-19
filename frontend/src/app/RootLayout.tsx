/**
 * RootLayout — the topmost layout component in the React Router tree.
 *
 * This component is the correct place to initialise auth state because it renders
 * INSIDE the RouterProvider, giving `useAuthController` access to `useNavigate`.
 *
 * Structure:
 *   AppProviders (QueryClientProvider + RouterProvider)
 *   └── RootLayout (AuthContext.Provider)          ← here
 *       ├── PublicRoute (/, /login, /register, *)
 *       └── ProtectedRoute → AppLayout → child pages
 *
 * @module RootLayout
 */

import { Outlet } from "react-router-dom";

import { useAuthController } from "../controllers/auth/use-auth-controller";
import { AuthContext } from "./AuthContext";
import { NetworkStatusBanner } from "../views/components/shared/NetworkStatusBanner";

/**
 * Initialises authentication state and provides it via AuthContext to the
 * entire application. Renders child routes via `<Outlet />`.
 *
 * Must be the root element of every route tree entry so that all child
 * components (including ProtectedRoute) can call `useAuthContext()`.
 */
export function RootLayout() {
  const auth = useAuthController();
  return (
    <AuthContext.Provider value={auth}>
      <NetworkStatusBanner />
      <Outlet />
    </AuthContext.Provider>
  );
}

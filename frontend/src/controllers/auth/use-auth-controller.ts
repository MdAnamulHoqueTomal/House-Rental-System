/**
 * Primary authentication controller hook.
 *
 * Responsibilities:
 * - Attempts a silent token refresh on app initialization to restore session.
 * - Provides the current authenticated user and loading state.
 * - Provides a `logout` action that clears auth state and redirects to /login.
 *
 * This hook is consumed by AppProviders (auth context) and ProtectedRoute.
 * All child components read auth state from this hook via context.
 *
 * @module use-auth-controller
 */

import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import type { PublicUserDto } from "@rental/contracts";

import { accessTokenStore } from "../../models/auth/access-token.store";
import { logoutUser, refreshSession } from "../../models/api/auth.api";
import { queryKeys } from "../../models/query-keys";

/** The shape of state provided by the auth controller. */
export interface AuthControllerState {
  /** The currently authenticated user, or null if unauthenticated. */
  user: PublicUserDto | null;
  /** True while the initial silent refresh is in progress. */
  isInitializing: boolean;
  /** True when a logout is in progress. */
  isLoggingOut: boolean;
  /** Initiates logout — clears server session, token, and navigates to /login. */
  logout: () => Promise<void>;
  /** Updates the user state in context (called after login/verify). */
  setUser: (user: PublicUserDto | null) => void;
}

/**
 * Manages the authenticated user session for the entire application.
 * Call this once at the AppProviders level and distribute via React context.
 *
 * @returns AuthControllerState containing user, loading flags, and logout action.
 */
export function useAuthController(): AuthControllerState {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [user, setUser] = useState<PublicUserDto | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Silent refresh on mount — restores session from the HttpOnly cookie
  useEffect(() => {
    let cancelled = false;

    async function initialize() {
      try {
        const session = await refreshSession();
        if (!cancelled) {
          accessTokenStore.set(session.tokens.accessToken);
          setUser(session.user);
        }
      } catch {
        // No active session — user is unauthenticated (not an error)
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setIsInitializing(false);
      }
    }

    void initialize();
    return () => {
      cancelled = true;
    };
  }, []);

  const logout = useCallback(async () => {
    setIsLoggingOut(true);
    try {
      await logoutUser();
    } catch {
      // Logout is best-effort — always clear local state
    } finally {
      accessTokenStore.clear();
      setUser(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.auth.all() });
      queryClient.clear();
      setIsLoggingOut(false);
      void navigate("/login");
    }
  }, [navigate, queryClient]);

  return { user, isInitializing, isLoggingOut, logout, setUser };
}
